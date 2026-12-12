// Public health check (B-5: the only function without requireUser). docs/13 section 4.1, docs/07 ABUSE-40.
// Exactly { ok: true }: no commit, no context, no env information.
import type { Config } from "@netlify/functions";

export default async (): Promise<Response> =>
  Response.json({ ok: true }, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

export const config: Config = { path: "/api/health", method: "GET" };
