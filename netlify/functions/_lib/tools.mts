// Agent tools for chat and jobs (docs/13 v2 §4.11, L-9, docs/07 SEC-AI-01..04, SEC-PATH-01..07). Server-side only.
// Owner: agent-console-engineer (B3 created the interface, C1 completed the handlers).
//
// read_repo_file: checkReadPath (SEC-PATH-05) → GitHub contents at main HEAD → `<data source="repo:<path>">` block.
// propose_changes: strict input (SEC-AI-03) → checkProposal (allow/deny/limits) → base files at main HEAD →
//   server-side diff, redFlags, executable, contentHash → stored as `pending` with createdBy → audit proposal_created.
//   The server sets every fact (SEC-AI-04); nothing from the model reaches GitHub until a human approves.
// The tool list is constant (no per-user variation), so it stays inside the cached prompt prefix.
// Errors go back to the model as {"ok":false,"errors":[codes]}; detailed reasons go only to the server log.
import { checkMessage, checkProposal, checkReadPath, contentHash, isExecutablePath, MODE, redFlags } from "./allowlist.mts";
import { unifiedDiff } from "./diff.mts";
import { getFile, getHead, githubConfig, GitHubError } from "./github.mts";
import { isDiffTruncated, newProposalId, PROPOSAL_TTL_MS, saveNewProposal, type Change, type Proposal } from "./proposals.mts";
import { tryAudit } from "./audit.mts";
import { HttpError } from "./auth.mts";

export interface ToolContext {
  agent: string;
  actor: { userId: string; role: string; aal: string };
  requestId: string;
  source: "chat" | "job";
  jobId: string | null;
  signal: AbortSignal;
  route?: string;
}

/** What the caller relays: `content` goes back to the model; `summary` is server-made text for the UI (a path or "N files"). */
export interface ToolOutcome {
  ok: boolean;
  content: string;
  summary: string;
  proposal?: { proposalId: string; files: number; message: string };
}

export const TOOL_NAMES = ["read_repo_file", "propose_changes"] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export const TOOL_DEFS = Object.freeze([
  {
    name: "read_repo_file",
    description:
      "Reads one UTF-8 text file from the repository at main HEAD and returns it inside a <data source=\"repo:<path>\"> block. " +
      "Use it to check a rule pack, doc or source file before you propose a change. Read-only allow-list: data/rules/**, src/**, " +
      "public/**, docs/**, tests/**, .claude/agents/**, .claude/skills/**, knowledge/**, CLAUDE.md and README.md; the deny-list still " +
      "wins (e.g. .env*, *.pem, *.key, .git, .claude/settings*.json, netlify/**, scripts/**, package.json). Anything else returns " +
      "{\"ok\":false,\"errors\":[code]}. One file per call, at most 200 KB, no directory listings.",
    input_schema: {
      type: "object",
      properties: { path: { type: "string", maxLength: 200, description: "Repo-relative path, e.g. data/rules/jp.json" } },
      required: ["path"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_changes",
    description:
      "Stores a PROPOSED change for a human to review. It does not modify the repository; a human must click Approve in the app. " +
      "Give the full new content of each file (1 to 10 files, each at most 200 KB, 500 KB in total), a one-line commit message " +
      "(at most 100 characters, no 'Word:' trailer form) and a rationale with sources. Deleting files is not supported. " +
      "Paths outside the write allow-list (data/rules/**, docs/**, src/**, public/**, tests/**, minus the deny-list) are refused. " +
      "Returns {\"ok\":true,\"proposalId\":\"prp_...\"} or {\"ok\":false,\"errors\":[codes]}.",
    input_schema: {
      type: "object",
      properties: {
        files: {
          type: "array", minItems: 1, maxItems: 10,
          items: {
            type: "object",
            properties: { path: { type: "string", maxLength: 200 }, content: { type: "string", maxLength: 204800 } },
            required: ["path", "content"],
            additionalProperties: false,
          },
        },
        message: { type: "string", minLength: 1, maxLength: 100 },
        rationale: { type: "string", minLength: 1, maxLength: 4000 },
      },
      required: ["files", "message", "rationale"],
      additionalProperties: false,
    },
  },
]);

/** SEC-PATH-01 canonical shape only (the real allow/deny decision is checkReadPath/checkProposal in allowlist.mts). */
export function canonicalPath(p: unknown): string | null {
  if (typeof p !== "string" || p.length === 0 || p.length > 200) return null;
  if (!/^[A-Za-z0-9._/-]+$/.test(p) || p.startsWith("/")) return null;
  for (const seg of p.split("/")) {
    if (seg === "" || seg === "." || seg === ".." || seg.startsWith("-") || seg.endsWith(".")) return null;
  }
  return p;
}

const err = (...codes: string[]) => JSON.stringify({ ok: false, errors: [...new Set(codes)] });

/** D3 #4: the first error code of a failed tool call, for the UI's `tool_use` event (`error`). A code only
 *  (`^[a-z_]{1,40}$`), never a message, body or path; "internal" if the content carries none. */
export function toolErrorCode(outcome: ToolOutcome): string | undefined {
  if (outcome.ok) return undefined;
  try {
    const first = (JSON.parse(outcome.content) as { errors?: unknown }).errors;
    const c = Array.isArray(first) ? first[0] : undefined;
    return typeof c === "string" && /^[a-z_]{1,40}$/.test(c) ? c : "internal";
  } catch { return "internal"; }
}
const logTool = (evt: string, data: Record<string, unknown>) => console.log(JSON.stringify({ level: "info", evt, ...data }));

/** Keeps a file from closing its own data block early (SEC-AI-02 is advisory, but cheap to keep intact). */
const escapeDataBlock = (s: string) => s.replace(/<\/data/gi, "&lt;/data");

/** GitHub/config failures → one tool error code (never a body or message). */
function upstreamCode(e: unknown): string {
  if (e instanceof GitHubError) return e.code === "github_auth_failed" ? "github_auth_failed" : e.code === "upstream_timeout" ? "upstream_timeout" : "upstream_error";
  if (e instanceof HttpError) return e.code === "config_error" ? "repository_unavailable" : e.code;
  return "internal";
}

async function readRepoFile(input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const raw = (input as { path?: unknown } | null)?.path;
  const path = canonicalPath(raw);
  if (!path) return { ok: false, content: err("invalid_path"), summary: "invalid path" };
  const chk = checkReadPath(path);
  if (!chk.ok) {
    logTool("tool.read_refused", { requestId: ctx.requestId, reason: chk.reason, path: path.slice(0, 80) });
    return { ok: false, content: err(chk.reason === "denied" || chk.reason === "not-allowed" ? "path_not_allowed" : "invalid_path"), summary: path };
  }
  try {
    const cfg = await githubConfig(ctx.requestId);
    const head = await getHead(cfg, ctx.signal);
    const f = await getFile(cfg, path, head, ctx.signal);
    if (f.kind === "missing") return { ok: false, content: err("not_found"), summary: path };
    if (f.kind === "not_file") return { ok: false, content: err("not_a_file"), summary: path };
    if (f.kind === "too_large") return { ok: false, content: err("too_large"), summary: path };
    if (f.kind === "binary") return { ok: false, content: err("binary"), summary: path };
    return { ok: true, content: `<data source="repo:${path}">\n${escapeDataBlock(f.content)}\n</data>`, summary: path };
  } catch (e) {
    return { ok: false, content: err(upstreamCode(e)), summary: path };
  }
}


/** SEC-AI-03 shape check. Returns the clean input or error codes. Unknown fields are rejected (docs/07 wins over "dropped"). */
export function validateProposeInput(input: unknown):
  { ok: true; files: { path: string; content: string }[]; message: string; rationale: string } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, errors: ["invalid_input"] };
  const o = input as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!["files", "message", "rationale"].includes(k)) errors.push("unknown_field");
  const { files, message, rationale } = o;
  if (!Array.isArray(files) || files.length < 1 || files.length > 10) errors.push("invalid_files");
  else {
    for (const f of files) {
      if (!f || typeof f !== "object" || Array.isArray(f)) { errors.push("invalid_files"); continue; }
      for (const k of Object.keys(f)) if (!["path", "content"].includes(k)) errors.push("unknown_field");
      const c = (f as { content?: unknown }).content;
      if (c === null) errors.push("delete_not_supported");
      else if (typeof c !== "string" || c.length > 204800) errors.push("invalid_content");
      if (typeof (f as { path?: unknown }).path !== "string") errors.push("invalid_path");
    }
  }
  if (!checkMessage(message)) errors.push("invalid_message");
  if (typeof rationale !== "string" || rationale.trim().length < 1 || rationale.length > 4000) errors.push("invalid_rationale");
  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  return { ok: true, files: (files as { path: string; content: string }[]).map((f) => ({ path: f.path, content: f.content })), message: message as string, rationale: rationale as string };
}

/** checkProposal reason → tool error code. */
function proposalCode(entry: string): string {
  const reason = entry.includes(": ") ? entry.slice(entry.lastIndexOf(": ") + 2) : entry;
  if (reason === "denied" || reason === "not-allowed") return "path_not_allowed";
  if (["not-a-string", "length", "charset", "absolute", "empty-segment", "dot-segment", "trailing-dot", "leading-dash"].includes(reason)) return "invalid_path";
  return reason.replace(/-/g, "_");
}

async function proposeChanges(input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const n = Array.isArray((input as { files?: unknown } | null)?.files) ? ((input as { files: unknown[] }).files.length) : 0;
  const summary = `${n} file${n === 1 ? "" : "s"}`;
  const v = validateProposeInput(input);
  if (!v.ok) return { ok: false, content: err(...v.errors), summary };
  const chk = checkProposal(v.files.map((f) => ({ ...f, mode: MODE })));
  if (!chk.ok) {
    logTool("tool.propose_refused", { requestId: ctx.requestId, agent: ctx.agent, errors: chk.errors.slice(0, 10) });
    return { ok: false, content: err(...chk.errors.map(proposalCode)), summary };
  }

  let cfg, baseCommit: string;
  const changes: Change[] = [];
  const diff = [];
  try {
    cfg = await githubConfig(ctx.requestId);
    baseCommit = await getHead(cfg, ctx.signal);
    for (const f of v.files) {
      const base = await getFile(cfg, f.path, baseCommit, ctx.signal);
      if (base.kind !== "file" && base.kind !== "missing") return { ok: false, content: err("base_unreadable"), summary };
      const before = base.kind === "file" ? base.content : null;
      if (before === f.content) return { ok: false, content: err("no_change"), summary };
      changes.push({ path: f.path, action: before === null ? "create" : "update", mode: MODE, content: f.content, beforeSha: base.kind === "file" ? base.sha : null, bytes: Buffer.byteLength(f.content, "utf8") });
      diff.push(unifiedDiff(f.path, before, f.content));
    }
  } catch (e) {
    return { ok: false, content: err(upstreamCode(e)), summary };
  }

  const now = Date.now();
  const p: Proposal = {
    id: newProposalId(), agent: ctx.agent, source: ctx.source, jobId: ctx.source === "job" ? ctx.jobId : null,
    repo: cfg.repo, branch: "main", baseCommit,
    message: v.message, rationale: v.rationale,
    changes, diff,
    truncated: diff.some((d) => d.truncated),
    redFlags: redFlags(changes), executable: changes.some((c) => isExecutablePath(c.path)),
    contentHash: contentHash(changes),
    status: "pending", approvingUntil: null,
    createdAt: new Date(now).toISOString(), expiresAt: new Date(now + PROPOSAL_TTL_MS).toISOString(),
    createdBy: { userId: ctx.actor.userId, role: ctx.actor.role },
    approvedBy: null, rejectedBy: null, rejectReason: null, commitSha: null, staleAt: null, failure: null,
  };
  await saveNewProposal(p);
  await tryAudit({
    type: "proposal_created", requestId: ctx.requestId, route: ctx.route ?? null, actor: ctx.actor,
    data: { proposalId: p.id, jobId: p.jobId, source: p.source, agent: p.agent, paths: changes.map((c) => c.path), contentHash: p.contentHash, redFlags: p.redFlags, executable: p.executable, files: changes.length, truncated: p.truncated === true },
  });
  // D27: tell the model at once, so it can split the change; Approve will refuse a truncated diff.
  const truncated = isDiffTruncated(p);
  return {
    ok: true,
    content: JSON.stringify(truncated
      ? { ok: true, proposalId: p.id, truncated: true, note: "The diff is over 200 KB and was cut, so this proposal cannot be approved. Propose smaller changes instead." }
      : { ok: true, proposalId: p.id }),
    summary: `${changes.length} file${changes.length === 1 ? "" : "s"}`,
    proposal: { proposalId: p.id, files: changes.length, message: p.message },
  };
}

/** Runs one tool call. Never throws: failures become { ok:false } outcomes with an error code (SEC-ENV-06: no stack, no secrets). */
export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  try {
    if (name === "read_repo_file") return await readRepoFile(input, ctx);
    if (name === "propose_changes") return await proposeChanges(input, ctx);
    return { ok: false, content: err("unknown_tool"), summary: "unknown tool" };
  } catch (e) {
    console.error(JSON.stringify({ level: "error", evt: "tool.internal", requestId: ctx.requestId, tool: name, name: (e as Error)?.name ?? "unknown" }));
    return { ok: false, content: err("internal"), summary: "tool failed" };
  }
}
