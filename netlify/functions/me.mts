// GET /api/me (auth level `user`, docs/13 §4.2, SEC-AUTH-07). Owner: supabase-auth-engineer (B2).
// Who am I, as the server sees it: the verified token's sub and aal, plus a fresh profiles.role read.
// The UI uses this for page guards only (UX); every console route checks again on its own.
// Rate limits and headers (wired by C1, R3 finding 1): per-IP authfail before any token work (401s count toward it),
// per-user `read` limit, and every response built by http.mts (no-store, nosniff, Content-Type, X-Request-Id).
import type { Config, Context } from "@netlify/functions";
import { HttpError, requireRole, requireUser } from "./_lib/auth.mts";
import { requireAal2 } from "./_lib/config.mts";
import { errorResponse, json, requestIdOf } from "./_lib/http.mts";
import { checkAuthFail, enforce, noteAuthFail } from "./_lib/ratelimit.mts";

const ROUTE = "/api/me";

export default async (req: Request, context?: Context): Promise<Response> => {
  const requestId = requestIdOf(context);
  const ip = context?.ip;
  try {
    if (req.method !== "GET") throw new HttpError(405, "method_not_allowed", { Allow: "GET" });
    await checkAuthFail(ip, requestId, ROUTE);
    let user, role;
    try {
      user = await requireUser(req);
      ({ role } = await requireRole(user, ["user", "super_admin"])); // no profile row -> 403 forbidden_role
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) await noteAuthFail(ip);
      throw err;
    }
    await enforce("read", { userId: user.userId, role, aal: user.aal }, requestId, ROUTE);
    const body = {
      userId: user.userId,
      role,
      aal: user.aal,
      mfaRequired: role === "super_admin" && requireAal2() && user.aal !== "aal2",
    };
    return json(body, requestId);
  } catch (err) {
    return errorResponse(err, requestId);
  }
};

export const config: Config = { path: "/api/me" };
