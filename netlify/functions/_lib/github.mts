// GitHub REST client for read_repo_file, propose_changes (base files) and Approve (one commit to main).
// Owner: C1. Docs: docs/09 Option B, docs/07 SEC-GH-01..04, knowledge/agent-console-engineer/examples/03-atomic-commit,
// GitHub REST "Git database" (refs, commits, trees) and "Repository contents" endpoints, API version 2022-11-28.
//
// - The ONLY module that reads GITHUB_TOKEN (SEC-GH-03). The token goes only to the resolved API host, is never
//   logged and never returned. GitHub error bodies are never passed upward: only a code and status.
// - Base URL: resolveUpstreamBaseUrl("GITHUB_API_URL") (SEC-ENV-03): ignored in production; outside production
//   only a loopback override is honoured, and WITHOUT one no request leaves (503 config_error), so a preview
//   deploy can never reach the real repository.
// - Every request: Authorization Bearer, Accept application/vnd.github+json, X-GitHub-Api-Version 2022-11-28,
//   a User-Agent (GitHub refuses requests without one), redirect: "error", and a per-call timeout under the
//   caller's overall deadline. Idempotent GETs are retried once on a network error or 5xx (R4 15d).
// - The ref update is `force: false` (fast-forward only). It is NEVER retried blindly (R4 15b/15c): see commitToMain.
import { HttpError } from "./auth.mts";
import { DEFAULT_GITHUB_API_URL, isProductionContext, readEnv, resolveUpstreamBaseUrl } from "./config.mts";
import { tryAudit } from "./audit.mts";
import { MODE } from "./allowlist.mts";
import { createHash } from "node:crypto";

export const DEFAULT_REPO = "jfoltz34/Finalizationinator";
export const BRANCH = "main";
const API_VERSION = "2022-11-28";
const USER_AGENT = "supplement-export-qa-console";
const PER_CALL_TIMEOUT_MS = 8_000;
export const MAX_READ_BYTES = 200 * 1024;
const SHA_RE = /^[0-9a-f]{40}$/;
const REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

export interface GitHubConfig { baseUrl: string; token: string; repo: string }

/** "github_auth_failed" (401), "upstream_error", "upstream_timeout", "not_fast_forward" (PATCH 422). */
export class GitHubError extends Error {
  code: "github_auth_failed" | "upstream_error" | "upstream_timeout" | "not_fast_forward";
  status: number | null;
  retryAfter: number | null;
  constructor(code: GitHubError["code"], status: number | null = null, retryAfter: number | null = null) {
    super(code);
    this.name = "GitHubError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** The §2.4 HttpError for a GitHubError (502 / 504; Retry-After when GitHub gave one). */
export function toHttpError(e: GitHubError): HttpError {
  const status = e.code === "upstream_timeout" ? 504 : 502;
  const code = e.code === "not_fast_forward" ? "upstream_error" : e.code;
  return new HttpError(status, code, e.retryAfter ? { "Retry-After": String(e.retryAfter) } : {});
}

let overrideAudited = false;

/** Validated config, or HttpError 503 config_error. */
export async function githubConfig(requestId: string): Promise<GitHubConfig> {
  const base = resolveUpstreamBaseUrl("GITHUB_API_URL", DEFAULT_GITHUB_API_URL);
  if (!base.ok) throw new HttpError(503, "config_error");
  if (base.ignoredOverride && !overrideAudited) {
    overrideAudited = true;
    await tryAudit({ type: "config_override_ignored", requestId, outcome: "error", code: "config_error", data: { name: "GITHUB_API_URL" } });
  }
  if (!isProductionContext() && !base.overridden) throw new HttpError(503, "config_error"); // SEC-GH-02: no real repo outside production
  const token = readEnv("GITHUB_TOKEN");
  if (!token) throw new HttpError(503, "config_error");
  const repo = readEnv("GITHUB_REPO") || DEFAULT_REPO;
  if (!REPO_RE.test(repo)) throw new HttpError(503, "config_error");
  return { baseUrl: base.url, token, repo };
}

export const commitUrl = (repo: string, sha: string) => `https://github.com/${repo}/commit/${sha}`;

function log(evt: string, data: Record<string, unknown>) {
  console.error(JSON.stringify({ level: "warn", evt, ...data }));
}

const encPath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

/** One request. Never echoes GitHub bodies; maps failures to GitHubError. */
async function gh(cfg: GitHubConfig, method: string, path: string, signal: AbortSignal, body?: unknown, opts: { allow404?: boolean } = {}): Promise<any> {
  const idempotent = method === "GET";
  for (let attempt = 0; attempt < (idempotent ? 2 : 1); attempt++) {
    let res: Response;
    try {
      res = await fetch(`${cfg.baseUrl}/repos/${cfg.repo}/${path}`, {
        method,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${cfg.token}`,
          "X-GitHub-Api-Version": API_VERSION,
          "User-Agent": USER_AGENT,
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.any([signal, AbortSignal.timeout(PER_CALL_TIMEOUT_MS)]),
        redirect: "error",
      });
    } catch (e) {
      const timeout = (e as Error)?.name === "TimeoutError" || signal.aborted;
      log("github.network", { method, step: path.split("/")[0], name: (e as Error)?.name ?? "unknown" });
      if (idempotent && attempt === 0 && !signal.aborted) continue;
      throw new GitHubError(timeout ? "upstream_timeout" : "upstream_error");
    }
    if (res.ok) return res.json();
    await res.body?.cancel().catch(() => {});
    if (res.status === 404 && opts.allow404) return null;
    const step = path.split("/").slice(0, 2).join("/").replace(/[0-9a-f]{40}/, ":sha");
    log("github.http_error", { method, step, status: res.status, githubRequestId: res.headers.get("x-github-request-id") });
    if (res.status === 401) {
      // SEC-GH-03: the UI maps github_auth_failed to "GitHub token expired or invalid; ask the owner to rotate it".
      throw new GitHubError("github_auth_failed", 401);
    }
    const remaining = res.headers.get("x-ratelimit-remaining");
    const retryAfterHdr = Number(res.headers.get("retry-after"));
    if ((res.status === 403 || res.status === 429) && (remaining === "0" || Number.isFinite(retryAfterHdr) && retryAfterHdr > 0)) {
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      const ra = retryAfterHdr > 0 ? retryAfterHdr : Number.isFinite(reset) ? Math.max(1, reset - Math.floor(Date.now() / 1000)) : 60;
      throw new GitHubError("upstream_error", res.status, Math.min(ra, 3600));
    }
    if (res.status === 422 && method === "PATCH") throw new GitHubError("not_fast_forward", 422);
    if (idempotent && attempt === 0 && res.status >= 500) continue;
    throw new GitHubError("upstream_error", res.status);
  }
  throw new GitHubError("upstream_error");
}

/** main HEAD commit SHA. */
export async function getHead(cfg: GitHubConfig, signal: AbortSignal): Promise<string> {
  const ref = await gh(cfg, "GET", `git/ref/heads/${BRANCH}`, signal);
  const sha = ref?.object?.sha;
  if (typeof sha !== "string" || !SHA_RE.test(sha)) throw new GitHubError("upstream_error");
  return sha;
}

export type RepoFile =
  | { kind: "file"; sha: string; content: string; bytes: number }
  | { kind: "missing" }
  | { kind: "not_file" }
  | { kind: "too_large"; bytes: number }
  | { kind: "binary" };

/** A file at `ref` via the contents API (blob SHA + UTF-8 text). Files over 200 KB are refused (R4 15g). */
export async function getFile(cfg: GitHubConfig, path: string, ref: string, signal: AbortSignal): Promise<RepoFile> {
  const r = await gh(cfg, "GET", `contents/${encPath(path)}?ref=${encodeURIComponent(ref)}`, signal, undefined, { allow404: true });
  if (r === null) return { kind: "missing" };
  if (Array.isArray(r) || r?.type !== "file") return { kind: "not_file" };
  const size = Number(r.size);
  if (typeof r.sha !== "string" || !SHA_RE.test(r.sha)) throw new GitHubError("upstream_error");
  if (!Number.isFinite(size) || size > MAX_READ_BYTES) return { kind: "too_large", bytes: size };
  if (r.encoding !== "base64" || typeof r.content !== "string") return { kind: "too_large", bytes: size }; // >1 MB: no inline content
  const buf = Buffer.from(r.content.replace(/\n/g, ""), "base64");
  let content: string;
  try { content = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return { kind: "binary" }; }
  if (content.includes("\u0000")) return { kind: "binary" };
  return { kind: "file", sha: r.sha, content, bytes: buf.length };
}

export interface CommitChange { path: string; action: "create" | "update"; content: string; beforeSha: string | null }

export type CommitResult =
  | { kind: "committed"; commitSha: string; head: string; recovered: boolean }
  | { kind: "stale"; head: string }
  /** failed BEFORE the ref PATCH: nothing changed on GitHub. */
  | { kind: "error_before_patch"; error: GitHubError }
  /** the ref PATCH itself failed (not a clean 422 retry case): main may or may not have moved; proposal → failed. */
  | { kind: "error_at_patch"; error: GitHubError };

/** SEC-APPR-09 stale rule (docs/13 §4.9): with HEAD ≠ baseCommit, any touched file whose blob ≠ beforeSha (or a create path that now exists) → stale. */
async function touchedFilesChanged(cfg: GitHubConfig, head: string, changes: CommitChange[], signal: AbortSignal): Promise<boolean> {
  for (const c of changes) {
    const f = await getFile(cfg, c.path, head, signal);
    if (c.action === "create") { if (f.kind !== "missing") return true; continue; }
    if (f.kind !== "file" || f.sha !== c.beforeSha) return true;
  }
  return false;
}

/**
 * One atomic commit on main (ADR-001; SEC-GH-04): HEAD → stale check → tree on HEAD (mode 100644, inline content)
 * → commit with parents [HEAD] → PATCH ref force:false.
 * - PATCH 422 (not a fast-forward): re-read the ref. Only if HEAD moved, redo the whole step ONCE from the new HEAD
 *   (stale check included); a second 422 → stale. If HEAD did not move, the 422 is not a race: upstream_error, no retry.
 * - PATCH timeout / network error: re-read main. Equal to our new commit → committed (recovered). Never re-PATCH.
 */
export async function commitToMain(
  cfg: GitHubConfig,
  args: { baseCommit: string; changes: CommitChange[]; message: string; proposalId?: string; rereadBudgetMs?: () => number },
  signal: AbortSignal,
): Promise<CommitResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let head: string, newSha: string;
    try {
      head = await getHead(cfg, signal);
      const headCommit = await gh(cfg, "GET", `git/commits/${head}`, signal);
      // Q-6 (optional part): main already carries THIS proposal (an earlier attempt's PATCH landed but was not
      // recorded) → committed, recovered. Only the exact trailer line the server writes counts.
      // W6 (A): the trailer alone is not enough; HEAD must also hold exactly our content for every changed path.
      // Otherwise fall through to the stale rule.
      if (head !== args.baseCommit && args.proposalId && hasProposalTrailer(headCommit?.message, args.proposalId)
        && await headHoldsOurContent(cfg, head, args.changes, signal)) {
        return { kind: "committed", commitSha: head, head, recovered: true };
      }
      if (head !== args.baseCommit && await touchedFilesChanged(cfg, head, args.changes, signal)) return { kind: "stale", head };
      const baseTree = headCommit?.tree?.sha;
      if (typeof baseTree !== "string" || !SHA_RE.test(baseTree)) throw new GitHubError("upstream_error");
      const tree = await gh(cfg, "POST", "git/trees", signal, {
        base_tree: baseTree,
        tree: args.changes.map((c) => ({ path: c.path, mode: MODE, type: "blob", content: c.content })),
      });
      if (typeof tree?.sha !== "string") throw new GitHubError("upstream_error");
      const commit = await gh(cfg, "POST", "git/commits", signal, { message: args.message, tree: tree.sha, parents: [head] });
      if (typeof commit?.sha !== "string" || !SHA_RE.test(commit.sha)) throw new GitHubError("upstream_error");
      newSha = commit.sha;
    } catch (e) {
      return { kind: "error_before_patch", error: e instanceof GitHubError ? e : new GitHubError("upstream_error") };
    }

    try {
      await gh(cfg, "PATCH", `git/refs/heads/${BRANCH}`, signal, { sha: newSha, force: false });
      return { kind: "committed", commitSha: newSha, head, recovered: false };
    } catch (e) {
      const err = e instanceof GitHubError ? e : new GitHubError("upstream_error");
      if (err.code === "not_fast_forward") {
        let now: string;
        try { now = await getHead(cfg, signal); } catch (re) { return { kind: "error_at_patch", error: re instanceof GitHubError ? re : err }; }
        if (now === newSha) return { kind: "committed", commitSha: newSha, head, recovered: true };
        if (now !== head) { if (attempt === 0) continue; return { kind: "stale", head: now }; } // raced: redo once
        return { kind: "error_before_patch", error: new GitHubError("upstream_error", 422) }; // main unchanged: nothing moved
      }
      if (err.code === "upstream_timeout" || err.status === null) {
        // The PATCH may have landed. Look once, never re-send it. Q-6/D5-6: the look is bounded by what is left
        // of the request (the deadline signal may already have fired), so it cannot run past the platform limit.
        const budget = Math.min(PER_CALL_TIMEOUT_MS, args.rereadBudgetMs ? args.rereadBudgetMs() : PER_CALL_TIMEOUT_MS);
        if (budget >= MIN_REREAD_MS) {
          try {
            const now = await getHead(cfg, AbortSignal.timeout(budget));
            if (now === newSha) return { kind: "committed", commitSha: newSha, head, recovered: true };
          } catch { /* unknown: fall through to failed */ }
        }
      }
      return { kind: "error_at_patch", error: err };
    }
  }
  return { kind: "error_before_patch", error: new GitHubError("upstream_error") };
}

const MIN_REREAD_MS = 200;

/** Git blob SHA-1 of UTF-8 text: sha1("blob <byte length>\0" + bytes). */
export function gitBlobSha(content: string): string {
  const bytes = Buffer.from(content, "utf8");
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

/** True only if every changed path at `ref` is a file whose blob SHA equals the SHA of our stored content. */
async function headHoldsOurContent(cfg: GitHubConfig, ref: string, changes: CommitChange[], signal: AbortSignal): Promise<boolean> {
  for (const c of changes) {
    const f = await getFile(cfg, c.path, ref, signal);
    if (f.kind !== "file" || f.sha !== gitBlobSha(c.content)) return false;
  }
  return true;
}

/** True if a commit message has the exact server trailer line `Proposal: <id>` (after the blank line). */
export function hasProposalTrailer(message: unknown, proposalId: string): boolean {
  if (typeof message !== "string") return false;
  const cut = message.lastIndexOf("\n\n");
  if (cut < 0) return false;
  return message.slice(cut + 2).split("\n").some((l) => l === `Proposal: ${proposalId}`);
}

export function isSha(s: unknown): s is string { return typeof s === "string" && SHA_RE.test(s); }
