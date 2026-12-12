// Approve -> ONE atomic commit on main with the GitHub Git Database API (ADR-001, ADR-003).
// Server-only (Netlify Function). The token comes from env and never leaves this module.
// Flow (GitHub REST docs: git/refs, git/commits, git/trees):
//   1. GET  /repos/{o}/{r}/git/ref/heads/main            -> head commit SHA
//   2. refuse if head != the SHA the proposal was reviewed against (re-review instead)
//   3. GET  /repos/{o}/{r}/git/commits/{head}            -> base tree SHA
//   4. POST /repos/{o}/{r}/git/trees  {base_tree, tree}   -> new tree (content inline; sha:null deletes)
//   5. POST /repos/{o}/{r}/git/commits {message, tree, parents:[head]}
//   6. PATCH /repos/{o}/{r}/git/refs/heads/main {sha, force:false}
//      force:false = fast-forward only. 422 means main moved under us: nothing changed, report conflict.

export class CommitError extends Error {
  constructor(code, message, extra = {}) { super(message); this.name = "CommitError"; this.code = code; Object.assign(this, extra); }
}

const API = "https://api.github.com";
const SHA = /^[0-9a-f]{40}$/;

/**
 * @param {object} o
 * @param {string} o.owner, o.repo, o.token, o.message
 * @param {string} o.reviewedBaseSha  main's SHA when the proposal was reviewed
 * @param {{path:string, action:"create"|"update"|"delete", content?:string}[]} o.changes
 * @param {(path:string)=>string|null} o.checkPath  allow-list check (docs/07 §4); returns a reason or null
 * @param {typeof fetch} [o.fetch]
 * @param {string} [o.apiBase]
 */
export async function commitToMain({ owner, repo, token, message, reviewedBaseSha, changes, checkPath,
  fetch: f = fetch, apiBase = API, timeoutMs = 8000 }) {
  // Re-validate at approve time: the stored proposal may be old, and the allow-list is enforced in code.
  if (!SHA.test(reviewedBaseSha ?? "")) throw new CommitError("invalid", "reviewedBaseSha must be a full SHA");
  if (!changes?.length || changes.length > 10) throw new CommitError("invalid", "1-10 changes required");
  for (const c of changes) {
    const why = checkPath(c.path);
    if (why) throw new CommitError("path_denied", `${c.path}: ${why}`);
    if (c.action === "delete" ? c.content !== undefined : typeof c.content !== "string")
      throw new CommitError("invalid", `${c.path}: content does not match action ${c.action}`);
  }

  const base = `${apiBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git`;
  const gh = async (method, path, body) => {
    let res;
    try {
      res = await f(base + path, {
        method,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "supplement-export-qa-console",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      throw new CommitError(e?.name === "TimeoutError" ? "timeout" : "network", `GitHub ${method} ${path} failed (${e?.name})`);
    }
    if (res.ok) return res.json();
    // Rate limits: 403 or 429 with x-ratelimit-remaining 0 or retry-after (GitHub rate-limit docs).
    const remaining = res.headers.get("x-ratelimit-remaining");
    const retryAfter = res.headers.get("retry-after");
    if ((res.status === 403 || res.status === 429) && (remaining === "0" || retryAfter)) {
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      throw new CommitError("rate_limited", "GitHub rate limit reached", {
        retryAfterSec: retryAfter ? Number(retryAfter) : Number.isFinite(reset) ? Math.max(0, reset - Math.floor(Date.now() / 1000)) : 60,
      });
    }
    // Never echo GitHub's body upward (could include request details); keep status + step only.
    if (res.status === 401) throw new CommitError("auth", "GitHub rejected the token (expired or revoked?)");
    if (res.status === 403 || res.status === 404) throw new CommitError("forbidden", `GitHub ${res.status} on ${method} ${path.split("/")[1]}: check token scope (Contents read/write on this repo only)`);
    if (res.status === 409) throw new CommitError("conflict", `GitHub 409 on ${method} ${path.split("/")[1]}`);
    if (res.status === 422 && method === "PATCH") throw new CommitError("conflict", "main moved during the commit (not a fast-forward); nothing was changed");
    throw new CommitError("upstream", `GitHub ${res.status} on ${method} ${path.split("/")[1]}`);
  };

  const ref = await gh("GET", "/ref/heads/main");
  const head = ref.object.sha;
  if (head !== reviewedBaseSha)
    throw new CommitError("stale", "main changed since this proposal was reviewed; regenerate the diff and review again", { head });

  const headCommit = await gh("GET", `/commits/${head}`);
  const tree = await gh("POST", "/trees", {
    base_tree: headCommit.tree.sha,
    tree: changes.map((c) => c.action === "delete"
      ? { path: c.path, mode: "100644", type: "blob", sha: null }
      : { path: c.path, mode: "100644", type: "blob", content: c.content }),
  });
  const commit = await gh("POST", "/commits", { message, tree: tree.sha, parents: [head] });
  const updated = await gh("PATCH", "/refs/heads/main", { sha: commit.sha, force: false });
  return { commitSha: commit.sha, previousSha: head, ref: updated.ref };
}
