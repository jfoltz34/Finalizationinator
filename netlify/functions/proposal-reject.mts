// POST /api/proposals/:id/reject (console) — docs/13 v2 §4.10. Owner: C1.
// Only a `pending` proposal can be rejected (compare-and-swap on the etag); anything else → 409 not_pending.
import type { Config, Context } from "@netlify/functions";
import { HttpError } from "./_lib/auth.mts";
import { consoleGate, errorResponse, json, readJson, requestIdOf } from "./_lib/http.mts";
import { casProposal, loadProposal, PRP_ID_RE } from "./_lib/proposals.mts";
import { tryAudit } from "./_lib/audit.mts";

const ROUTE = "/api/proposals/:id/reject";
export const BODY_CAP_BYTES = 2048;

export function parseRejectBody(body: unknown): string | null {
  const bad = () => new HttpError(400, "invalid_request");
  if (!body || typeof body !== "object" || Array.isArray(body)) throw bad();
  for (const k of Object.keys(body)) if (k !== "reason") throw bad();
  const reason = (body as { reason?: unknown }).reason;
  if (reason === undefined || reason === null) return null;
  if (typeof reason !== "string" || reason.length > 500) throw bad();
  return reason.trim() === "" ? null : reason;
}

export default async (req: Request, context: Context): Promise<Response> => {
  const requestId = requestIdOf(context);
  try {
    const caller = await consoleGate(req, context, { route: ROUTE, methods: ["POST"], kind: "reject" });
    const id = context?.params?.id ?? "";
    if (!PRP_ID_RE.test(id)) throw new HttpError(404, "proposal_not_found");
    const reason = parseRejectBody(await readJson(req, BODY_CAP_BYTES));
    const loaded = await loadProposal(id);
    if (!loaded) throw new HttpError(404, "proposal_not_found");
    const { p, etag } = loaded;
    if (p.status !== "pending") throw new HttpError(409, "not_pending");
    p.status = "rejected";
    p.rejectedBy = { userId: caller.user.userId, role: caller.role, aal: caller.user.aal, at: new Date().toISOString() };
    p.rejectReason = reason;
    if (!(await casProposal(p, etag)).ok) throw new HttpError(409, "not_pending");
    await tryAudit({ type: "proposal_rejected", requestId, route: ROUTE, actor: caller.actor, data: { proposalId: id } });
    return json({ proposalId: id, status: "rejected" }, requestId);
  } catch (err) {
    return errorResponse(err, requestId);
  }
};

export const config: Config = { path: "/api/proposals/:id/reject" };
