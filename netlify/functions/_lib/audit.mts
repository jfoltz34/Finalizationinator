// Append-only audit events (docs/13 §6.3, docs/07 SEC-AUD). One key per event; newest sorts first:
//   store "audit", key <ctx>/<13-digit (9999999999999 - epoch ms)>-<8 random hex>
// Never stores email, IP, token, prompt text or file content (B-8).
import { ctxKey, deployContext, stateStore } from "./blobs.mts";

export type AuditType =
  | "auth.denied" | "console.break_glass" | "chat.start" | "chat.end" | "job.create" | "job.end"
  | "proposal.create" | "proposal.commit" | "proposal.reject" | "proposal.stale" | "proposal.fail" | "ratelimit.hit";

export interface AuditActor { userId: string; role: string | null; aal: string | null }
export interface AuditUsage { inputTokens: number; outputTokens: number; cacheReadInputTokens: number; cacheCreationInputTokens: number }

export interface AuditInput {
  type: AuditType;
  outcome: "ok" | "denied" | "error";
  requestId: string;
  actor?: AuditActor | null;
  code?: string | null;
  agent?: string | null;
  model?: string | null;
  jobId?: string | null;
  proposalId?: string | null;
  contentHash?: string | null;
  commitSha?: string | null;
  usage?: AuditUsage | null;
}

export function auditKeySuffix(now = Date.now()): string {
  const inv = String(9999999999999 - now).padStart(13, "0");
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${inv}-${rnd}`;
}

/** Builds the full §6.3 record (unknown fields dropped, missing ones null). */
export function auditRecord(e: AuditInput, now = Date.now()) {
  const id = auditKeySuffix(now);
  return {
    id,
    at: new Date(now).toISOString(),
    context: deployContext(),
    type: e.type,
    actor: e.actor ? { userId: e.actor.userId, role: e.actor.role ?? null, aal: e.actor.aal ?? null } : null,
    outcome: e.outcome,
    code: e.code ?? null,
    agent: e.agent ?? null,
    model: e.model ?? null,
    jobId: e.jobId ?? null,
    proposalId: e.proposalId ?? null,
    contentHash: e.contentHash ?? null,
    commitSha: e.commitSha ?? null,
    usage: e.usage ?? null,
    requestId: e.requestId,
  };
}

/** Writes one event. Throws on failure, so callers that must fail closed (Approve, SEC-AUD-03) can. */
export async function writeAudit(e: AuditInput): Promise<void> {
  const rec = auditRecord(e);
  await stateStore("audit").setJSON(ctxKey(rec.id), rec, { onlyIfNew: true });
}

/** Best effort: logs a one-line notice (no data) if the write fails. For chat/list events. */
export async function tryAudit(e: AuditInput): Promise<void> {
  try { await writeAudit(e); } catch { console.error(`[audit] write failed for ${e.type} (${e.requestId})`); }
}
