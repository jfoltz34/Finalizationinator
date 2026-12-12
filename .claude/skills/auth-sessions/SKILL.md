---
name: auth-sessions
description: 'The app''s session model with Supabase Auth: Bearer access tokens instead of cookies, the per-request auth chain on every Function, Origin and JSON checks on POSTs, the auth-failure rate limit and sign-out. Use when building or reviewing login, logout, session handling or the order of checks in any /api/* handler.'
---
# Authentication and sessions (Supabase Auth)

**Sessions belong to Supabase Auth ([ADR-004](../../../docs/decisions.md)). The browser sends `Authorization: Bearer <access_token>`; Functions verify it and read the role on every request. There are no auth cookies.** Detail: skills `supabase-auth-flows` (browser), `supabase-token-verification` (Functions), `supabase-rls-roles` (database); contract [docs/13](../../../docs/13-app-contract.md); controls [docs/07](../../../docs/07-agent-console-security.md).

## Check order in every `/api/*` handler (except `GET /api/health`)
1. Method allowed; for POST: `Content-Type: application/json` and `Origin` exactly equal to `SITE_URL` (never `URL`, `DEPLOY_URL`, `DEPLOY_PRIME_URL`). Else 403.
2. Auth-failure limiter: 30 failures / 10 min per IP (`authfail`), checked before verification; 429 with `Retry-After`.
3. `requireUser(req)` → 401 `unauthorized` | 503 `auth_unavailable` | 503 `config_error`.
4. `requireRole(user, roles, opts)` → 403 `forbidden_role` | 403 `mfa_required` | 503. Console routes: `super_admin` + `aal2` (`requireConsole`).
5. Approve only: `requireUser(req, { forceGetUser: true })`, `strictAal`, then `requireStepUp(user)` → 403 `step_up_required`.
6. Per-user rate limits (skill `rate-limiting-cost-control`), then the handler's work.
- Error bodies are generic (`toResponse`): no reason, stack or token. Every response: `Cache-Control: no-store`, `nosniff`, `Content-Type`.

## Browser session
- supabase-js keeps the session in `localStorage` (`sb-<project-ref>-auth-token`) and refreshes it. Hence strict CSP, Trusted Types and `textContent` only.
- `src/app/api.js` adds the Bearer token; on 401 refresh once and retry once, then go to `/auth/?mode=signin&next=<page>`.
- Sign-out: `supabase.auth.signOut()` (scope global, local fallback), clear `sessionStorage`, go to `/`.
- Page guards are UX only; the Functions decide.

## Superseded (do not build)
The first design's shared password gate: `APP_PASSWORD_HASH`, `SESSION_SECRET`, the signed session cookie, `requireSession()`, `/api/auth/login|logout` and the login lockout. ADR-004 retired them. `_lib/config.mts` lists those two names in `FORBIDDEN_ENV_NAMES`, so setting either fails the build.
