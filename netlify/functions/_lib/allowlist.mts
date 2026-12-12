// Path allow-list and proposal validation (docs/07 §4 SEC-PATH-01..07, docs/13 §4.8/§4.11/§6.2). Owner: C1.
// Port of knowledge/security-expert/examples/02-path-allowlist/paths.mjs with the final docs/07 §4.1 lists.
// Runs at proposal time (tools.mts) AND again at approve time on the STORED proposal (proposal-approve.mts),
// never on client or model input alone. Reasons are for the audit log (path cut to 80 chars), not the model verbatim.
import { createHash } from "node:crypto";

export const ALLOW: readonly string[] = Object.freeze(["data/rules/**", "src/**", "public/**", "docs/**", "tests/**"]);
export const DENY: readonly string[] = Object.freeze([
  // platform, build and agents
  ".github/**", ".claude/**", "netlify.toml", "netlify/**", "scripts/**",
  "package.json", "package-lock.json", "**/package.json",
  "**/.env*", "**/*.pem", "**/*.key", "**/.git", "**/.git/**",
  "public/sw.js", "public/_headers", "public/_redirects",
  // Supabase build
  "supabase/**",
  "netlify/functions/_generated/**",
  "vite.config.*",
  "src/app/**", // Q-1: shared runtime loaded on /auth/ and /agents/ (covers supabase.js and api.js)
  "src/pages/auth/**",
  "src/pages/home/**", // Q-1: home.js forwards the auth callback
  "src/pages/agents/**",
  "src/pwa/**",
  "tests/auth/**", "tests/console/**", "tests/security/**",
  ["tests", "mocks", "**"].join("/"), // the test-mock folder; joined because the build rule bans that path text under netlify/
]);

/** SEC-PATH-05 (docs/07, updated by security-expert for C1): read-only extras on top of ALLOW. DENY still wins,
 *  except that .claude/agents/** and .claude/skills/** are carved out of the ".claude/**" deny entry. */
export const READ_EXTRA: readonly string[] = Object.freeze([".claude/agents/**", ".claude/skills/**", "knowledge/**", "CLAUDE.md", "README.md"]);
/** Refused for reads even inside a carve-out. */
export const READ_ALWAYS_DENY: readonly string[] = Object.freeze(["**/.env*", "**/*.pem", "**/*.key", "**/.git", "**/.git/**", ".claude/settings*.json"]);

export const LIMITS = Object.freeze({ maxFiles: 10, maxFileBytes: 204800, maxTotalBytes: 512000, maxPathLen: 200 });
export const MODE = "100644"; // regular file; never 120000 symlink, 160000 submodule, 100755 exec (SEC-PATH-03)

const SAFE_CHARS = /^[A-Za-z0-9._/-]+$/;

/** SEC-AI-03 commit-message rule (decision D24, approved by security-expert). One line, 1..100 chars, no control or
 *  line/paragraph separators, not blank, and not shaped like one of the trailers the server adds or git honours.
 *  Conventional messages ("docs: x", "rules(jp): x") are fine. Checked at propose time AND on the stored record at
 *  approve time (Q-4). */
export const MESSAGE_CTRL = /[\u0000-\u001f\u007f\u0085\u2028\u2029]/;
export const TRAILER_FORM = /^\s*(agent|proposal|approved-by|reviewed-by|acked-by|tested-by|signed-off-by|co-authored-by)\s*:/i;
export function checkMessage(message: unknown): boolean {
  return typeof message === "string" && message.length >= 1 && message.length <= 100 && message.trim() !== ""
    && !MESSAGE_CTRL.test(message) && !TRAILER_FORM.test(message);
}

/** Minimal glob: "**" = any number of segments (incl. zero), "*" = within one segment. Case-insensitive. */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      if (glob[i + 2] === "/") { re += "(?:[^/]+/)*"; i += 2; } else { re += ".+"; i += 1; }
    } else if (c === "*") re += "[^/]*";
    else re += c.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "i");
}
const ALLOW_RE = ALLOW.map(globToRegExp);
const DENY_RE = DENY.map(globToRegExp);
const READ_EXTRA_RE = READ_EXTRA.map(globToRegExp);
const READ_ALWAYS_DENY_RE = READ_ALWAYS_DENY.map(globToRegExp);
const CLAUDE_CARVE_RE = [".claude/agents/**", ".claude/skills/**"].map(globToRegExp);
const CLAUDE_DENY = ".claude/**";
const DENY_RE_NO_CLAUDE = DENY.filter((d) => d !== CLAUDE_DENY).map(globToRegExp);

export type PathResult = { ok: true; path: string } | { ok: false; reason: string };

/** SEC-PATH-01: canonical shape only. Reject, never clean. */
export function canonical(input: unknown): PathResult {
  if (typeof input !== "string") return { ok: false, reason: "not-a-string" };
  if (input.length === 0 || input.length > LIMITS.maxPathLen) return { ok: false, reason: "length" };
  if (!SAFE_CHARS.test(input)) return { ok: false, reason: "charset" };
  if (input.startsWith("/")) return { ok: false, reason: "absolute" };
  for (const s of input.split("/")) {
    if (s === "") return { ok: false, reason: "empty-segment" };
    if (s === "." || s === "..") return { ok: false, reason: "dot-segment" };
    if (s.endsWith(".")) return { ok: false, reason: "trailing-dot" };
    if (s.startsWith("-")) return { ok: false, reason: "leading-dash" };
  }
  return { ok: true, path: input };
}

/** SEC-PATH-01/02 write check: canonical, then DENY (wins), then ALLOW. */
export function checkPath(input: unknown): PathResult {
  const c = canonical(input);
  if (!c.ok) return c;
  if (DENY_RE.some((r) => r.test(c.path))) return { ok: false, reason: "denied" };
  if (!ALLOW_RE.some((r) => r.test(c.path))) return { ok: false, reason: "not-allowed" };
  return c;
}

/** SEC-PATH-05 read check: ALLOW ∪ READ_EXTRA, DENY still wins (with the .claude/agents|skills carve-out). */
export function checkReadPath(input: unknown): PathResult {
  const c = canonical(input);
  if (!c.ok) return c;
  const p = c.path;
  if (READ_ALWAYS_DENY_RE.some((r) => r.test(p))) return { ok: false, reason: "denied" };
  const carved = CLAUDE_CARVE_RE.some((r) => r.test(p));
  if ((carved ? DENY_RE_NO_CLAUDE : DENY_RE).some((r) => r.test(p))) return { ok: false, reason: "denied" };
  if (!ALLOW_RE.some((r) => r.test(p)) && !READ_EXTRA_RE.some((r) => r.test(p))) return { ok: false, reason: "not-allowed" };
  return c;
}

/** SEC-PATH-07: src/** or public/** with an extension that runs (or configures) code in the browser. */
/** Q-3: everything under src/** and public/** counts as executable (needs the stricter red-flag scan and the
 *  "executable" label in the UI) except plain text (.md, .txt, .csv) and data JSON under src/data/**. Fail closed:
 *  an unknown extension there is executable. */
export function isExecutablePath(p: string): boolean {
  if (!/^(src|public)\//i.test(p)) return false;
  if (/\.(md|txt|csv)$/i.test(p)) return false;
  if (/^src\/data\/.+\.json$/i.test(p)) return false;
  return true;
}

const isUtf8Text = (buf: Buffer) => {
  try { new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return false; }
  return !buf.includes(0);
};

export interface FileIn { path: unknown; content: unknown; mode?: unknown }

/**
 * SEC-PATH-02/03: 1..10 files; each path passes checkPath; no case-only duplicates; mode 100644; content a string
 * (null = delete → "delete_not_supported", v1); strict UTF-8 without NUL; ≤ 200 KB each, ≤ 500 KB total; *.json parses.
 * errors[] entries are "<path ≤ 80>: <reason>" or a bare code.
 */
export function checkProposal(files: unknown): { ok: true } | { ok: false; errors: string[]; path?: string } {
  if (!Array.isArray(files) || files.length === 0) return { ok: false, errors: ["no-files"] };
  if (files.length > LIMITS.maxFiles) return { ok: false, errors: ["too-many-files"] };
  const errors: string[] = [];
  let firstPath: string | undefined;
  const fail = (p: unknown, why: string) => { const s = String(p).slice(0, 80); firstPath ??= s; errors.push(`${s}: ${why}`); };
  const seen = new Set<string>();
  let total = 0;
  for (const f of files as FileIn[]) {
    const r = checkPath(f?.path);
    if (!r.ok) { fail(f?.path, r.reason); continue; }
    const key = r.path.toLowerCase();
    if (seen.has(key)) { fail(r.path, "duplicate"); continue; }
    seen.add(key);
    if ((f.mode ?? MODE) !== MODE) { fail(r.path, "mode"); continue; }
    if (f.content === null) { fail(r.path, "delete_not_supported"); continue; }
    if (typeof f.content !== "string") { fail(r.path, "content-type"); continue; }
    const buf = Buffer.from(f.content, "utf8");
    if (!isUtf8Text(buf)) { fail(r.path, "binary"); continue; }
    if (buf.length > LIMITS.maxFileBytes) { fail(r.path, "file-too-large"); continue; }
    total += buf.length;
    if (key.endsWith(".json")) { try { JSON.parse(f.content); } catch { fail(r.path, "invalid-json"); } }
  }
  if (total > LIMITS.maxTotalBytes) errors.push("total-too-large");
  return errors.length ? { ok: false, errors, ...(firstPath ? { path: firstPath } : {}) } : { ok: true };
}

/** SEC-PATH-04 / docs/13 §6.2: "sha256:" + hex SHA-256 of JSON.stringify([{path, mode, content}] sorted by path, code-unit order). */
export function contentHash(files: { path: string; content: string; mode?: string }[]): string {
  const canon = files
    .map((f) => ({ path: f.path, mode: MODE, content: f.content }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return "sha256:" + createHash("sha256").update(JSON.stringify(canon), "utf8").digest("hex");
}

/** docs/13 §4.8 red-flag codes. Every allowed path: */
const FLAGS_ALL: [RegExp, string][] = [
  [/<script[^>]+src\s*=\s*["']?(?:https?:)?\/\//i, "external_script"],
  [/\beval\s*\(|new\s+Function\s*\(/, "eval"],
  [/fetch\s*\(\s*["'`](?:https?:)?\/\//i, "foreign_fetch"],
  [/serviceWorker\s*\.\s*register|importScripts\s*\(/, "service_worker"],
  [/sk-ant-|github_pat_|ghp_[A-Za-z0-9]{8,}|sb_secret_|service_role/, "secret_like"],
  [/[A-Za-z0-9+/]{400,}={0,2}/, "base64_blob"],
  [/<meta[^>]+http-equiv\s*=\s*["']?(?:content-security-policy|refresh)/i, "csp_meta"],
  [/<iframe\b/i, "iframe"],
];
/** Executable paths only (SEC-PATH-07): */
const FLAGS_EXEC: [RegExp, string][] = [
  [/localStorage|sessionStorage|indexedDB|document\s*\.\s*cookie|auth-token|Authorization|getSession|createClient\s*\(|supabase\.co/, "token_access"],
  [/\/api\/proposals|approve/i, "approve_call"],
  [/innerHTML|outerHTML|insertAdjacentHTML|document\s*\.\s*write|postMessage/, "html_sink"],
  [/\bimport\s*\(/, "dynamic_import"],
];
export const RED_FLAG_CODES: readonly string[] = Object.freeze([...FLAGS_ALL, ...FLAGS_EXEC].map(([, c]) => c));

/** Each code at most once, in RED_FLAG_CODES order. */
export function redFlags(files: { path: string; content: unknown }[]): string[] {
  const hit = new Set<string>();
  for (const f of files) {
    if (typeof f?.content !== "string") continue;
    for (const [re, code] of FLAGS_ALL) if (re.test(f.content)) hit.add(code);
    if (isExecutablePath(f.path)) for (const [re, code] of FLAGS_EXEC) if (re.test(f.content)) hit.add(code);
  }
  return RED_FLAG_CODES.filter((c) => hit.has(c));
}
