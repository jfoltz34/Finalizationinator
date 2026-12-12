// Append-only audit events (docs/13 v2 §6.3, docs/07 SEC-AUD-01/-02). One key per event, newest sorts first:
//   store "audit", key ${ctx}:audit/<13-digit (9999999999999 - epoch ms)>-<requestId>
// Never stores tokens, keys, emails, passwords, prompt text, file content or request bodies.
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
// Keys that must never reach the audit store even if a caller passes them in data.
const BANNED_DATA_KEYS = /^(token|jwt|authorization|apikey|api_key|key|secret|password|email|prompt|content|body|messages|text)$/i;

export function auditKeySuffix(requestId: string, now = Date.now()): string {
  const inv = String(9999999999999 - now).padStart(13, "0");
  return `${inv}-${requestId}`;
}

function cleanData(e: AuditInput, type: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(e.data ?? {})) {
    if (BANNED_DATA_KEYS.test(k) || k === "ip") continue;
    out[k] = v;
  }
  if (e.outcome && e.outcome !== "ok") out.outcome = e.outcome;
  if (e.code) out.code = e.code;
  if (e.ip && IP_TYPES.has(type)) out.ip = String(e.ip).slice(0, 64);
  // Keep each event small; a runaway field is replaced, never truncated mid-JSON.
  return JSON.stringify(out).length > 4096 ? { code: e.code ?? null, oversized: true } : out;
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
