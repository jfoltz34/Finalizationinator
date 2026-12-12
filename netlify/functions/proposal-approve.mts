// POST /api/proposals/:id/approve (approve level) — docs/13 v2 §4.9, docs/07 §9 SEC-APPR-01..10, ADR-001, ADR-003.
// Owner: C1. The one route that changes the live site: one fast-forward commit straight to main.
//
// Steps (stop at the first failure; numbers are docs/13 §4.9):
//   1  POST, JSON, Sec-Fetch-Site, Origin                                     415 / 403 forbidden_origin
//      config (503 config_error), per-IP authfail (429)                        (§2.3 steps 3-4)
//   2  requireUser(req, {forceGetUser:true})                                   401 / 503 auth_unavailable
//   3  requireRole(user, ["super_admin"], {aal:"aal2", strictAal:true})        403 forbidden_role / mfa_required
//   4  requireStepUp(user): a totp amr entry ≤ 600 s old                       403 step_up_required
//   5  context gate (production, or ALLOW_TEST_APPROVE=1 + loopback GITHUB_API_URL), `approve` rate limit, body
//   6  load (strong); pending, or approving with an expired lease; ≤ 24 h; CAS → approving + 120 s lease
//      a truncated diff (D27, SEC-APPR-06) → 422 diff_truncated before the lease, status untouched
//   7  recompute contentHash (stored and body), checkProposal + checkMessage, redFlags/confirmRedFlags  409/422/428
//   8  approve_attempt audit (fail closed: 503 audit_unavailable) → lock:commit (409 commit_busy) →
//      strong re-read: still OUR lease, else 409 not_pending (status untouched)
//   9  GitHub: stale rule, one tree + one commit with server trailers, PATCH force:false (github.mts commitToMain)
//  10  committed + commitSha + approvedBy; audit approve_committed; lock released in finally.
// Status after a failure past step 6: pending (hash_mismatch, invalid, confirm_required, audit_unavailable,
// commit_busy, GitHub errors before the PATCH), unchanged (not_pending at step 8), stale, or failed (PATCH failed).
// Every failure from step 5 on writes approve_denied with the code.
// Overall deadline (R4 finding 1): t0 at entry; GitHub work stops at FUNCTION_TIME_LIMIT_MS − 1500 ms − elapsed.
import type { Config, Context } from "@netlify/functions";
import { HttpError, requireRole, requireStepUp, requireUser, type AuthUser, type Role } from "./_lib/auth.mts";
import { isLoopbackUrl, isProductionContext, loadAuthConfig, readEnv } from "./_lib/config.mts";
import { deadlineSignal, errorResponse, hardRemainingMs, json, readJson, requestIdOf, requireJsonPost, requireMethod } from "./_lib/http.mts";
import { checkAuthFail, enforce, noteAuthFail } from "./_lib/ratelimit.mts";
import { tryAudit, writeAudit } from "./_lib/audit.mts";
import { checkMessage, checkProposal, contentHash, redFlags } from "./_lib/allowlist.mts";
import { commitToMain, commitUrl, githubConfig, toHttpError } from "./_lib/github.mts";
import {
  acquireCommitLock, casProposal, HASH_RE, tryLocalLock, isDiffTruncated, isExpired, LEASE_MS, loadProposal, PRP_ID_RE, releaseCommitLock, updateProposal,
  type Proposal, type ProposalStatus,
} from "./_lib/proposals.mts";

const ROUTE = "/api/proposals/:id/approve";
export const BODY_CAP_BYTES = 1024;

export function parseApproveBody(body: unknown): { contentHash: string; confirmRedFlags: boolean } {
  const bad = () => new HttpError(400, "invalid_request");
  if (!body || typeof body !== "object" || Array.isArray(body)) throw bad();
  for (const k of Object.keys(body)) if (k !== "contentHash" && k !== "confirmRedFlags") throw bad();
  const { contentHash: h, confirmRedFlags: c } = body as { contentHash?: unknown; confirmRedFlags?: unknown };
  if (typeof h !== "string" || !HASH_RE.test(h)) throw bad();
  if (c !== undefined && typeof c !== "boolean") throw bad();
  return { contentHash: h, confirmRedFlags: c === true };
}

/** SEC-CTX-02 / SEC-ENV-03: production, or the explicit test switch with a LOOPBACK GitHub URL (set, parsed, loopback). */
export function approveAllowedInContext(): boolean {
  if (isProductionContext()) return true;
  if (readEnv("ALLOW_TEST_APPROVE") !== "1") return false;
  const raw = readEnv("GITHUB_API_URL");
  if (!raw) return false;
  try { const u = new URL(raw); return (u.protocol === "http:" || u.protocol === "https:") && isLoopbackUrl(u) && !u.username && !u.password; }
  catch { return false; }
}

export default async (req: Request, context: Context): Promise<Response> => {
  const t0 = Date.now();
  const requestId = requestIdOf(context);
  const ip = context?.ip;
  const proposalId = context?.params?.id ?? "";
  let actor: { userId: string; role: Role; aal: string } | null = null;
  let lease: string | null = null;      // the approvingUntil value WE wrote (step 6)
  let lockOwner: string | null = null;  // lock:commit owner token (step 8)
  let releaseLocal: (() => void) | null = null; // W7 in-process try-lock per proposal

  const denied = (code: string, stage: string) =>
    tryAudit({ type: "approve_denied", requestId, route: ROUTE, actor, outcome: "denied", code, data: { proposalId: PRP_ID_RE.test(proposalId) ? proposalId : null, stage } });

  /** Moves the proposal out of OUR lease (only if it still carries it). */
  const settle = (status: ProposalStatus, extra: Partial<Proposal> = {}) =>
    updateProposal(proposalId, (p) => p.status === "approving" && p.approvingUntil === lease, (p) => ({ ...p, ...extra, status, approvingUntil: null }));

  try {
    // ---- 1: transport + §2.3 steps 3-4 ----
    requireMethod(req, "POST");
    requireJsonPost(req);
    const cfg = loadAuthConfig();
    if (!cfg.ok) {
      await tryAudit({ type: cfg.problem === "forbidden_env_present" ? "forbidden_env_present" : "config_error", requestId, route: ROUTE, outcome: "error", code: "config_error", data: { problem: cfg.problem } });
      throw new HttpError(503, "config_error");
    }
    await checkAuthFail(ip, requestId, ROUTE);

    // ---- 2-4: approve-level auth ----
    let user: AuthUser;
    try {
      user = await requireUser(req, { forceGetUser: true });
      const { role } = await requireRole(user, ["super_admin"], { aal: "aal2", strictAal: true });
      actor = { userId: user.userId, role, aal: user.aal };
      requireStepUp(user, { maxAgeSeconds: 600 });
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
        await noteAuthFail(ip, err); // D25: 401s except reason "expired"
        await tryAudit({ type: "auth_denied", requestId, route: ROUTE, actor, outcome: "denied", code: err.code, ip });
      }
      throw err;
    }

    // ---- 5: context gate, rate limit, body ----
    if (!approveAllowedInContext()) { await denied("approve_disabled_in_context", "context"); throw new HttpError(403, "approve_disabled_in_context"); }
    await enforce("approve", actor, requestId, ROUTE);
    const body = parseApproveBody(await readJson(req, BODY_CAP_BYTES));
    if (!PRP_ID_RE.test(proposalId)) throw new HttpError(404, "proposal_not_found");
    const gh = await githubConfig(requestId); // before the lease, so a config error never strands a proposal

    // W7: a second approve of the same proposal in this function instance is refused before it touches the store.
    releaseLocal = tryLocalLock(`prp:${proposalId}`);
    if (!releaseLocal) { await denied("not_pending", "local"); throw new HttpError(409, "not_pending"); }

    // ---- 6: load and consume (CAS → approving + lease) ----
    const loaded = await loadProposal(proposalId);
    if (!loaded) throw new HttpError(404, "proposal_not_found");
    const now = Date.now();
    const p0 = loaded.p;
    const leaseExpired = p0.status === "approving" && Date.parse(p0.approvingUntil ?? "") < now;
    if (p0.status !== "pending" && !leaseExpired) { await denied("not_pending", "load"); throw new HttpError(409, "not_pending"); }
    if (isExpired(p0, now)) { await denied("expired", "load"); throw new HttpError(410, "expired"); }
    // D27 / SEC-APPR-06: a diff the human could not see in full is never approved. Before the lease, no
    // approve_attempt audit, status untouched.
    if (isDiffTruncated(p0)) { await denied("diff_truncated", "diff"); throw new HttpError(422, "diff_truncated"); }
    const myLease = new Date(now + LEASE_MS).toISOString();
    const took = await casProposal({ ...p0, status: "approving", approvingUntil: myLease }, loaded.etag);
    if (!took.ok) { await denied("not_pending", "lease"); throw new HttpError(409, "not_pending"); }
    lease = myLease;
    const p: Proposal = { ...p0, status: "approving", approvingUntil: myLease };

    // ---- 7: integrity of what the human saw ----
    const recomputed = contentHash(p.changes);
    if (recomputed !== p.contentHash || recomputed !== body.contentHash) {
      await settle("pending"); await denied("hash_mismatch", "hash"); throw new HttpError(409, "hash_mismatch");
    }
    const chk = checkProposal(p.changes);
    if (!chk.ok || !checkMessage(p.message)) { // Q-4: the full message rule again, on the stored record
      await settle("pending"); await denied("invalid", "paths");
      throw new HttpError(422, "invalid", {}, !chk.ok && chk.path ? { path: chk.path } : {});
    }
    if (redFlags(p.changes).length > 0 && !body.confirmRedFlags) {
      await settle("pending"); await denied("confirm_required", "red_flags"); throw new HttpError(428, "confirm_required");
    }

    // ---- 8: audit first (fail closed), commit lock, then re-read: still our lease? ----
    try {
      await writeAudit({ type: "approve_attempt", requestId, route: ROUTE, actor, data: { proposalId, contentHash: p.contentHash, paths: p.changes.map((c) => c.path), files: p.changes.length } });
    } catch {
      await settle("pending"); await denied("audit_unavailable", "audit"); throw new HttpError(503, "audit_unavailable", { "Retry-After": "5" });
    }
    lockOwner = await acquireCommitLock();
    if (!lockOwner) { await settle("pending"); await denied("commit_busy", "lock"); throw new HttpError(409, "commit_busy", { "Retry-After": "5" }); }
    const again = await loadProposal(proposalId);
    if (!again || again.p.status !== "approving" || again.p.approvingUntil !== lease) {
      lease = null; // not ours any more: touch nothing
      await denied("not_pending", "reread"); throw new HttpError(409, "not_pending");
    }

    // ---- 9: one commit on main ----
    const message = `${p.message}\n\nAgent: ${p.agent}\nProposal: ${p.id}\nApproved-by: supabase-user ${actor.userId}`;
    const result = await commitToMain(gh, {
      baseCommit: p.baseCommit,
      changes: p.changes.map((c) => ({ path: c.path, action: c.action, content: c.content, beforeSha: c.beforeSha })),
      message,
      proposalId: p.id,
      rereadBudgetMs: () => hardRemainingMs(t0),
    }, deadlineSignal(t0));

    if (result.kind === "stale") {
      await settle("stale", { staleAt: new Date().toISOString() }); await denied("stale", "github"); throw new HttpError(409, "stale");
    }
    if (result.kind === "error_before_patch") {
      const e = toHttpError(result.error);
      await settle("pending"); await denied(e.code, "github"); throw e;
    }
    if (result.kind === "error_at_patch") {
      const e = toHttpError(result.error);
      await settle("failed", { failure: e.code }); await denied(e.code, "github_patch"); throw e;
    }

    // ---- 10: record the commit ----
    const approvedBy = { userId: actor.userId, role: actor.role, aal: actor.aal, at: new Date().toISOString() };
    const saved = await settle("committed", { commitSha: result.commitSha, approvedBy });
    if (!saved) console.error(JSON.stringify({ level: "error", evt: "approve.record_lost", requestId, proposalId, commitSha: result.commitSha }));
    lease = null;
    await tryAudit({ type: "approve_committed", requestId, route: ROUTE, actor, data: { proposalId, commitSha: result.commitSha, paths: p.changes.map((c) => c.path), files: p.changes.length, recovered: result.recovered } });
    return json({ proposalId, status: "committed", commitSha: result.commitSha, commitUrl: commitUrl(p.repo, result.commitSha), files: p.changes.length }, requestId);
  } catch (err) {
    if (lease && !(err instanceof HttpError)) {
      // Unexpected failure while holding the lease: hand the proposal back unless GitHub may have moved.
      await settle("pending").catch(() => null);
      await denied("internal", "unexpected");
    }
    return errorResponse(err, requestId);
  } finally {
    try { if (lockOwner) await releaseCommitLock(lockOwner); } finally { releaseLocal?.(); }
  }
};

export const config: Config = { path: "/api/proposals/:id/approve" };
