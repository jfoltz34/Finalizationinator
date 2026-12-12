// Public health check (B-5: the only function without requireUser). Returns no data about the deploy.
import type { Config } from "@netlify/functions";

export default async (): Promise<Response> =>
  Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });

export const config: Config = { path: "/api/health", method: "GET" };
