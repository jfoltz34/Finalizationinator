// Public health check (B-5: the only function without requireUser). docs/13 section 4.1.
// Exactly { ok, commit, context }. Never reports which env vars are set.
import type { Config, Context } from "@netlify/functions";

export default async (_req: Request, ctx?: Context): Promise<Response> => {
  const ref = Netlify.env.get("COMMIT_REF"); // may be unset at function runtime [verify]
  const context = Netlify.env.get("CONTEXT") || ctx?.deploy?.context || "dev";
  return Response.json(
    { ok: true, commit: ref ? ref.slice(0, 7) : null, context },
    { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } },
  );
};

export const config: Config = { path: "/api/health", method: "GET" };
