// In-memory GitHub REST mock (port 54323): the Git Database API pieces Approve uses plus contents GET.
// Repo test-owner/test-repo, token test-github-token. Test-only: no network, no real repository.
// Rules enforced like the real API: User-Agent required (403), bad token 401, PATCH ref with force:false must be a
// fast-forward (else 422 "Update is not a fast forward"), tree entries take sha OR content (not both).
// Control: /__health, /__test/state, /__test/commits, /__test/reset, /__test/push-other, /__test/rate-limit,
//          /__test/fault {match:"PATCH git/refs/heads/main", mode:"422-unchanged"|"timeout-after-apply", times, hangMs}
import crypto from "node:crypto";
import { readBody, sendJson, listen, isMain } from "./http-util.mjs";

export const GITHUB_MOCK_PORT = 54323;
export const TEST_GITHUB_TOKEN = "test-github-token";
export const TEST_REPO = "test-owner/test-repo";
export const DEFAULT_SEED = {
  "docs/README.md": "# Test repo docs\n",
  "src/app/hello.js": "export const hello = 'world';\n",
  "data/rules/eu.json": "{\"country\":\"EU\"}\n",
  "public/index.html": "<!doctype html><title>t</title>\n",
  "public/sw.js": "// service worker (denied path)\n",
  "netlify.toml": "[build]\n  command = \"npm run build\"\n",
  "package.json": "{\"name\":\"test\"}\n",
};

const sha1 = (s) => crypto.createHash("sha1").update(s).digest("hex");
/** Real git blob id: sha1("blob <bytes>\0<content>"). */
export const gitBlobSha = (content) => crypto.createHash("sha1").update(`blob ${Buffer.byteLength(content)}\0`).update(content).digest("hex");

export async function startGitHubMock({ port = Number(process.env.GITHUB_MOCK_PORT ?? GITHUB_MOCK_PORT), token = TEST_GITHUB_TOKEN, repo = TEST_REPO, files = DEFAULT_SEED } = {}) {
  const state = {};
  const putBlob = (content) => { const s = gitBlobSha(content); state.blobs.set(s, content); return s; };
  const putTree = (map) => { const s = sha1(`tree ${JSON.stringify([...map].sort())}`); state.trees.set(s, new Map(map)); return s; };

  function reset() {
    state.blobs = new Map(); state.trees = new Map(); state.commits = new Map();
    state.requests = []; state.created = []; state.faults = []; state.rateLimited = false;
    const tree = putTree(Object.entries(files).map(([p, c]) => [p, putBlob(c)]));
    const root = sha1("commit root"); state.commits.set(root, { tree, parents: [], message: "root", author: null });
    state.main = root; state.root = root;
  }
  reset();

  const isAncestor = (anc, sha) => { const st = [sha]; const seen = new Set(); while (st.length) { const s = st.pop(); if (s === anc) return true; if (seen.has(s)) continue; seen.add(s); st.push(...(state.commits.get(s)?.parents ?? [])); } return false; };
  const filesOnMain = () => Object.fromEntries([...state.trees.get(state.commits.get(state.main).tree)].map(([p, s]) => [p, state.blobs.get(s)]));
  const describeCommit = (sha) => {
    const c = state.commits.get(sha); const tree = state.trees.get(c.tree); const parent = c.parents[0] ? state.trees.get(state.commits.get(c.parents[0]).tree) : new Map();
    const changed = { added: [], modified: [], deleted: [] };
    for (const [p, s] of tree) { if (!parent.has(p)) changed.added.push(p); else if (parent.get(p) !== s) changed.modified.push(p); }
    for (const p of parent.keys()) if (!tree.has(p)) changed.deleted.push(p);
    return { sha, parents: c.parents, message: c.message, author: c.author, ...changed };
  };

  const handler = async (req, res) => {
    const url = new URL(req.url, "http://x");
    const { json: body, invalid } = await readBody(req);
    const p = url.pathname;
    if (p === "/__health") return sendJson(res, 200, { ok: true, mock: "github", repo });
    if (p === "/__test/state") return sendJson(res, 200, { main: state.main, root: state.root, files: filesOnMain(), requests: state.requests });
    if (p === "/__test/commits") { const out = []; for (let s = state.main; s && s !== state.root; s = state.commits.get(s).parents[0]) out.unshift(describeCommit(s)); return sendJson(res, 200, out); }
    if (p === "/__test/reset" && req.method === "POST") { reset(); return sendJson(res, 200, { ok: true, main: state.main }); }
    if (p === "/__test/fault" && req.method === "POST") { state.faults.push({ match: body.match ?? "PATCH git/refs/heads/main", mode: body.mode, times: body.times ?? 1, hangMs: body.hangMs ?? 30_000 }); return sendJson(res, 200, { faults: state.faults.length }); }
    if (p === "/__test/rate-limit" && req.method === "POST") { state.rateLimited = body?.on !== false; return sendJson(res, 200, { rateLimited: state.rateLimited }); }
    if (p === "/__test/push-other" && req.method === "POST") { // somebody else pushes to main (forces a stale base)
      const t = new Map(state.trees.get(state.commits.get(state.main).tree)); t.set(body.path, putBlob(body.content ?? ""));
      const s = sha1(`other ${state.main} ${body.path} ${state.commits.size}`); state.commits.set(s, { tree: putTree(t), parents: [state.main], message: "other", author: null }); state.main = s;
      return sendJson(res, 200, { main: s });
    }

    state.requests.push({ method: req.method, path: p, search: url.search, body, headers: { authorization: req.headers.authorization ? "<present>" : undefined, "user-agent": req.headers["user-agent"], accept: req.headers.accept } });
    if (!req.headers["user-agent"]) return sendJson(res, 403, { message: "Request forbidden by administrative rules. Please make sure your request has a User-Agent header" });
    const auth = req.headers.authorization ?? "";
    if (auth !== `Bearer ${token}` && auth !== `token ${token}`) return sendJson(res, 401, { message: "Bad credentials" });
    if (state.rateLimited) return sendJson(res, 403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 120) });
    if (invalid) return sendJson(res, 400, { message: "Problems parsing JSON" });

    // fault injection: mode "422-unchanged" = 422 with HEAD untouched; "timeout-after-apply" = the update is applied, the response never arrives
    const fault = state.faults.find((f) => f.times > 0 && f.match === `${req.method} ${p.slice(`/repos/${repo}/`.length)}`);
    if (fault && fault.mode === "422-unchanged") { fault.times--; return sendJson(res, 422, { message: "Update is not a fast forward" }); }

    const prefix = `/repos/${repo}/`;
    if (!p.startsWith(prefix)) return sendJson(res, 404, { message: "Not Found" });
    const r = p.slice(prefix.length);

    if (req.method === "GET" && (r === "git/ref/heads/main" || r === "git/refs/heads/main")) return sendJson(res, 200, { ref: "refs/heads/main", object: { sha: state.main, type: "commit" } });
    if (req.method === "GET" && r.startsWith("git/commits/")) {
      const sha = r.slice("git/commits/".length), c = state.commits.get(sha);
      return c ? sendJson(res, 200, { sha, message: c.message, tree: { sha: c.tree }, parents: c.parents.map((x) => ({ sha: x })) }) : sendJson(res, 404, { message: "Not Found" });
    }
    if (req.method === "GET" && r.startsWith("git/blobs/")) {
      const c = state.blobs.get(r.slice("git/blobs/".length));
      return c === undefined ? sendJson(res, 404, { message: "Not Found" }) : sendJson(res, 200, { sha: r.slice(10), encoding: "base64", content: Buffer.from(c).toString("base64"), size: Buffer.byteLength(c) });
    }
    if (req.method === "POST" && r === "git/blobs") {
      if (typeof body?.content !== "string") return sendJson(res, 422, { message: "Validation Failed" });
      const content = body.encoding === "base64" ? Buffer.from(body.content, "base64").toString("utf8") : body.content;
      return sendJson(res, 201, { sha: putBlob(content) });
    }
    if (req.method === "POST" && r === "git/trees") {
      const base = body?.base_tree ? state.trees.get(body.base_tree) : new Map();
      if (!base) return sendJson(res, 422, { message: "base_tree not found" });
      const next = new Map(base);
      for (const e of body.tree ?? []) {
        if ("sha" in e && "content" in e) return sendJson(res, 422, { message: "Must supply either tree.sha or tree.content, not both" });
        if (e.mode === "120000") return sendJson(res, 422, { message: "symlink entries are not accepted by this mock (test of the symlink-mode rule)" });
        if (e.sha === null) { if (!next.delete(e.path)) return sendJson(res, 422, { message: `path ${e.path} does not exist` }); }
        else if (e.content !== undefined) next.set(e.path, putBlob(e.content));
        else if (state.blobs.has(e.sha)) next.set(e.path, e.sha);
        else return sendJson(res, 422, { message: `GitRPC::BadObjectState: blob ${e.sha} not found` });
      }
      return sendJson(res, 201, { sha: putTree(next) });
    }
    if (req.method === "POST" && r === "git/commits") {
      if (!state.trees.has(body?.tree) || !body?.message || !Array.isArray(body.parents)) return sendJson(res, 422, { message: "Validation Failed" });
      const s = sha1(`commit ${body.tree} ${body.parents.join()} ${body.message} ${state.commits.size}`);
      state.commits.set(s, { tree: body.tree, parents: body.parents, message: body.message, author: body.author ?? null });
      state.created.push(s);
      return sendJson(res, 201, { sha: s });
    }
    if (req.method === "PATCH" && r === "git/refs/heads/main") {
      if (!state.commits.has(body?.sha)) return sendJson(res, 422, { message: "Object does not exist" });
      if (!body.force && !isAncestor(state.main, body.sha)) return sendJson(res, 422, { message: "Update is not a fast forward" });
      state.main = body.sha;
      if (fault?.mode === "timeout-after-apply") { fault.times--; await new Promise((r) => setTimeout(r, fault.hangMs)); return req.destroy(); }
      return sendJson(res, 200, { ref: "refs/heads/main", object: { sha: body.sha, type: "commit" } });
    }
    if (req.method === "GET" && r.startsWith("contents/")) {
      const path = decodeURIComponent(r.slice("contents/".length)).replace(/\/$/, "");
      const f = filesOnMain();
      if (path in f) return sendJson(res, 200, { type: "file", encoding: "base64", name: path.split("/").pop(), path, sha: gitBlobSha(f[path]), size: Buffer.byteLength(f[path]), content: Buffer.from(f[path]).toString("base64") });
      const kids = Object.keys(f).filter((k) => k.startsWith(`${path}/`));
      if (!kids.length) return sendJson(res, 404, { message: "Not Found" });
      const names = new Map(); for (const k of kids) { const rest = k.slice(path.length + 1); const [first, ...more] = rest.split("/"); names.set(first, more.length ? "dir" : "file"); }
      return sendJson(res, 200, [...names].map(([n, type]) => ({ type, name: n, path: `${path}/${n}` })));
    }
    return sendJson(res, 404, { message: "Not Found" });
  };

  const srv = await listen(handler, port);
  return {
    url: srv.url, port: srv.port, state, reset, close: srv.close, token, repo, filesOnMain,
    commits: () => { const out = []; for (let s = state.main; s && s !== state.root; s = state.commits.get(s).parents[0]) out.unshift(describeCommit(s)); return out; },
    pushOther: (path, content) => { const t = new Map(state.trees.get(state.commits.get(state.main).tree)); t.set(path, putBlob(content)); const s = sha1(`other ${state.main} ${path} ${state.commits.size}`); state.commits.set(s, { tree: putTree(t), parents: [state.main], message: "other", author: null }); state.main = s; },
  };
}

if (isMain(import.meta.url)) {
  const m = await startGitHubMock();
  console.log(`[github-mock] listening on ${m.url} (repo ${m.repo})`);
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => m.close().then(() => process.exit(0)));
}
