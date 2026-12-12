// GET /api/me (auth level `user`, docs/13 §4.2, SEC-AUTH-07). Owner: supabase-auth-engineer (B2).
// Who am I, as the server sees it: the verified token's sub and aal, plus a fresh profiles.role read.
// The UI uses this for page guards only (UX); every console route checks again on its own.
import type { Config, Context } from "@netlify/functions";
import { HttpError, requireRole, requireUser, toResponse } from "./_lib/auth.mts";
import { requireAal2 } from "./_lib/config.mts";

export default async (req: Request, context?: Context): Promise<Response> => {
  const requestId = context?.requestId || crypto.randomUUID();
  try {
    if (req.method !== "GET") throw new HttpError(405, "method_not_allowed", { Allow: "GET" });
    const user = await requireUser(req);
    const { role } = await requireRole(user, ["user", "super_admin"]); // no profile row -> 403 forbidden_role
    // TODO(C1): per-user `read` rate limit (docs/13 §2.6) and the per-IP authfail limit, from _lib/ratelimit.mts.
    const body = {
      userId: user.userId,
      role,
      aal: user.aal,
      mfaRequired: role === "super_admin" && requireAal2() && user.aal !== "aal2",
    };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Request-Id": requestId },
    });
  } catch (err) {
    return toResponse(err, requestId);
  }
};

export const config: Config = { path: "/api/me" };
