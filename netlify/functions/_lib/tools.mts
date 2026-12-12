// Agent tools for chat and jobs (docs/13 v2 §4.11, L-9, docs/07 SEC-AI-01..04). Server-side only.
//
// OWNER: C1 (agent-console-engineer, wave 3) completes this file. B3 created it with:
//   - the fixed tool definitions (TOOL_DEFS) and the runTool() interface that agent-chat.mts calls;
//   - input validation (unknown fields dropped, SEC-AI-03 shapes);
//   - handlers that REFUSE until C1 wires them: read_repo_file needs checkReadPath (_lib/allowlist.mts) and
//     the GitHub contents read (_lib/github.mts); propose_changes needs checkProposal, the base files at
//     main HEAD, the server-side diff and the proposal store. Until then both return { ok:false } to the
//     model and nothing is read or stored.
// The tool list is constant (no per-user variation), so it stays inside the cached prompt prefix.

export interface ToolContext {
  agent: string;
  actor: { userId: string; role: string; aal: string };
  requestId: string;
  source: "chat" | "job";
  jobId: string | null;
  signal: AbortSignal;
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
      "Use it to check a rule pack, doc or source file before you propose a change. Only paths on the read allow-list work " +
      "(data/rules/**, docs/**, src/**, public/**, tests/**, knowledge/**, .claude/agents/**, .claude/skills/**, CLAUDE.md, README.md); " +
      "anything else returns {\"ok\":false,\"errors\":[code]}. One file per call, at most 200 KB, no directory listings.",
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

const err = (...codes: string[]) => JSON.stringify({ ok: false, errors: codes });

/** Runs one tool call. Never throws: failures become { ok:false } outcomes with an error code (SEC-ENV-06: no stack, no secrets). */
export async function runTool(name: string, input: unknown, _ctx: ToolContext): Promise<ToolOutcome> {
  try {
    if (name === "read_repo_file") {
      const path = canonicalPath((input as { path?: unknown } | null)?.path);
      if (!path) return { ok: false, content: err("invalid_path"), summary: "invalid path" };
      // C1: checkReadPath(path) → GitHub contents at main HEAD → `<data source="repo:${path}">…</data>`.
      return { ok: false, content: err("not_available"), summary: path };
    }
    if (name === "propose_changes") {
      const files = (input as { files?: unknown } | null)?.files;
      const n = Array.isArray(files) ? files.length : 0;
      // C1: SEC-AI-03 validation → checkProposal → base files + baseCommit → diff, redFlags, contentHash → store → audit proposal_created.
      return { ok: false, content: err("not_available"), summary: `${n} file${n === 1 ? "" : "s"}` };
    }
    return { ok: false, content: err("unknown_tool"), summary: "unknown tool" };
  } catch {
    return { ok: false, content: err("internal"), summary: "tool failed" };
  }
}
