// Append-only audit events (docs/13 v2 §6.3, docs/07 SEC-AUD-01/-02). One key per event, newest sorts first:
//   store "audit", key ${ctx}:audit/<13-digit (9999999999999 - epoch ms)>-<requestId>
// Never stores tokens, keys, emails, passwords, prompt text, file content or request bodies: data keys are
// allow-listed per event type (DATA_KEYS below).
// data.ip is kept ONLY on auth_denied and rate_limited events.
//
// writeAudit() also accepts the shape auth.mts sends through its audit hand-off
// ({ type, actor: {userId, role, aal}, outcome, code, requestId }) and maps it to the same record.
import { ctxKey, deployContext, stateStore } from "./blobs.mts";

export interface AuditActor { userId: string; role?: string | null; aal?: string | null }

export interface AuditInput {
  type: string;                                   // SEC-AUD-02 name, e.g. "chat_start", "auth_denied"
  requestId?: string | null;
  route?: string | null;                          // the config.path pattern, e.g. "/api/agents/:name/chat"
  actor?: AuditActor | null;                      // or the flat fields below
  userId?: string | null;
  role?: string | null;
  aal?: string | null;
  outcome?: "ok" | "denied" | "error";
  code?: string | null;
  data?: Record<string, unknown>;
  ip?: string | null;                             // only stored for auth_denied / rate_limited
}

const TYPE_RE = /^[a-z][a-z0-9_.]{0,63}$/;
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const IP_TYPES = new Set(["auth_denied", "rate_limited"]);
// Older names some callers may still send; stored under the SEC-AUD-02 name.
const LEGACY: Record<string, string> = {
  "auth.denied": "auth_denied", "console.break_glass": "aal2_break_glass", "chat.start": "chat_start",
  "ratelimit.hit": "rate_limited", "proposal.create": "proposal_created", "proposal.commit": "approve_committed",
  "proposal.reject": "proposal_rejected", "job.create": "job_start",
};
// Per-type allow-list of data keys (docs/13 §6.3, R3 finding 2). Anything not listed is dropped, so a caller can
// never smuggle a token, an email, prompt text or file content into the store. Values must be scalars
// (string ≤ 200 chars, finite number, boolean, null); only the keys in ARRAY_KEYS may hold a short array of strings.
// `outcome`, `code` and (for IP_TYPES) `ip` are added by cleanData itself.
const DATA_KEYS: Record<string, readonly string[]> = {
  auth_denied: [],
  aal2_break_glass: [],
  config_error: ["problem", "name"],
  config_override_ignored: ["name"],
  forbidden_env_present: ["problem"],
  rate_limited: ["kind"],
  chat_start: ["agent", "model"],
  job_start: ["jobId", "agent", "model"],
  job_step: ["jobId", "step", "status", "tokens", "inputTokens", "outputTokens"],
  proposal_created: ["proposalId", "jobId", "source", "agent", "paths", "contentHash", "redFlags", "executable", "files", "truncated"],
  approve_attempt: ["proposalId", "contentHash", "paths", "files"],
  approve_denied: ["proposalId", "stage", "status"],
  approve_committed: ["proposalId", "commitSha", "paths", "files", "recovered"],
  proposal_rejected: ["proposalId"],
};
const ARRAY_KEYS = new Set(["paths", "redFlags"]);
const MAX_STR = 200;
const MAX_ARRAY = 20;

export function auditKeySuffix(requestId: string, now = Date.now()): string {
  const inv = String(9999999999999 - now).padStart(13, "0");
  return `${inv}-${requestId}`;
}

function scalar(v: unknown): { ok: true; v: string | number | boolean | null } | { ok: false } {
  if (v === null || typeof v === "boolean") return { ok: true, v };
  if (typeof v === "number") return Number.isFinite(v) ? { ok: true, v } : { ok: false };
  if (typeof v === "string") return { ok: true, v: v.slice(0, MAX_STR) };
  return { ok: false };
}

function cleanData(e: AuditInput, type: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const allowed = DATA_KEYS[type] ?? [];
  for (const k of allowed) {
    if (!e.data || !Object.prototype.hasOwnProperty.call(e.data, k)) continue;
    const v = e.data[k];
    if (Array.isArray(v)) {
      if (!ARRAY_KEYS.has(k)) continue;
      out[k] = v.filter((x) => typeof x === "string").slice(0, MAX_ARRAY).map((x) => (x as string).slice(0, 80));
      continue;
    }
    const s = scalar(v);
    if (s.ok) out[k] = s.v;
  }
  if (e.outcome && e.outcome !== "ok") out.outcome = e.outcome;
  const code = e.code ?? (typeof e.data?.code === "string" ? e.data.code : null); // auth.mts sends its problem as data.code
  if (code) out.code = String(code).slice(0, 64);
  if (e.ip && IP_TYPES.has(type)) out.ip = String(e.ip).slice(0, 64);
  return out;
}

/** The full §6.3 record. */
export function auditRecord(e: AuditInput, now = Date.now()) {
  const type = LEGACY[e.type] ?? e.type;
  if (!TYPE_RE.test(type)) throw new Error("invalid audit type");
  const requestId = typeof e.requestId === "string" && SAFE_ID.test(e.requestId) ? e.requestId : crypto.randomUUID();
  const userId = e.actor?.userId ?? e.userId ?? null;
  return {
    id: `audit/${auditKeySuffix(requestId, now)}`,
    ts: new Date(now).toISOString(),
    context: deployContext(),
    requestId,
    type,
    userId: typeof userId === "string" ? userId : null,
    role: e.actor?.role ?? e.role ?? null,
    aal: e.actor?.aal ?? e.aal ?? null,
    route: e.route ?? null,
    data: cleanData(e, type),
  };
}

/** Writes one event. Throws on failure so callers that must fail closed (Approve, SEC-AUD-03; break-glass) can. */
export async function writeAudit(e: AuditInput): Promise<void> {
  const rec = auditRecord(e);
  const res = await stateStore("audit").setJSON(ctxKey(rec.id), rec, { onlyIfNew: true });
  if (!res.modified) {
    // Same requestId and millisecond (two events in one request): keep both, never overwrite.
    const again = { ...rec, id: `${rec.id}-${crypto.randomUUID().slice(0, 8)}` };
    await stateStore("audit").setJSON(ctxKey(again.id), again, { onlyIfNew: true });
  }
}

/** Best effort (chat, list, rate-limit events): a failed write logs one line with no data and never throws. */
export async function tryAudit(e: AuditInput): Promise<void> {
  try { await writeAudit(e); } catch { console.error(JSON.stringify({ level: "error", evt: "audit.write_failed", type: e.type })); }
}
