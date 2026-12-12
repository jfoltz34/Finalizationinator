---
name: netlify-functions
description: Write Netlify Functions in TypeScript with Web Request/Response, streaming and config.path routing. Use when creating or changing anything under netlify/functions.
---
# Netlify Functions

```ts
import type { Context, Config } from "@netlify/functions";
export default async (req: Request, context: Context) => {
  const key = Netlify.env.get("ANTHROPIC_API_KEY");   // server-side only
  return Response.json({ ok: true });
};
export const config: Config = { path: "/api/example" };
```
- One endpoint per file in `netlify/functions/*.mts`. Shared helpers in `netlify/functions/_lib/` (auth, rate limit, errors).
- Every handler except `GET /api/health` runs, in order: method → for POST the JSON content-type + `Origin === SITE_URL` check → `requireUser(req)` → `requireRole(...)` (console: `requireConsole`; Approve adds `requireStepUp`) before any other work (skills `auth-sessions`, `supabase-token-verification`). Errors via `toResponse`; every response `Cache-Control: no-store`, `nosniff`, `Content-Type`.
- Streaming: return a `ReadableStream` body. It still counts against the function's execution limit.
- Upstream base URLs via `resolveUpstreamBaseUrl` (test overrides `ANTHROPIC_BASE_URL`/`GITHUB_API_URL` honoured only when `CONTEXT !== "production"`). Upstream calls: `AbortSignal.timeout(8000)`; map failures to 502 with a generic message plus request id. Never return stack traces or env values.
- Limits **[verify on docs.netlify.com]**: the official `@netlify/functions` 7.0.0 package ships `SYNCHRONOUS_FUNCTION_TIMEOUT = 30` (seconds); older docs said 10 s default / 26 s max. Until the Free-plan value is confirmed, keep each step **well under 10 s**; the whole-request budget is `FUNCTION_TIME_LIMIT_MS` (default 26000, set by the owner after reading the real Free-plan limit). Payloads ~6 MB. Background functions (`-background` suffix, 15 min) may not exist on the Free plan ([ADR-002](../../../docs/decisions.md)).
- Files read at runtime (rule packs, generated agents.json) must be in `included_files` in `netlify.toml` or imported.
- Test locally with `netlify dev`.
