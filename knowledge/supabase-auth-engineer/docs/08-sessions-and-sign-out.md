Source: https://supabase.com/docs/guides/auth/sessions
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/sessions.mdx (repo commit 6cf74b7e)
Source: https://supabase.com/docs/guides/auth/signout
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/signout.mdx
Source: Auth error codes via `mcp__Supabase__search_docs` `error(code:…, service: AUTH)`: `session_not_found`, `user_not_found`, `bad_jwt`
Source: Auth server `internal/api/auth.go` (`authenticateBearerToken`, `maybeLoadUserOrSession`), `internal/api/api.go` (routes), `internal/api/logout.go`, `internal/models/sessions.go`, https://github.com/supabase/auth (commit 3272cc4d)
Read on: 2026-12-12

# Sessions, sign-out and what `GET /auth/v1/user` checks

Applies to: docs/07 SEC-AUTH-14 and SEC-APPR-02, `requireUser(req, { forceGetUser: true })`, the sign-out button.

## Answer first (routed question 1: "does GET /auth/v1/user reject the access token of a signed-out session?")
**Yes.** Confirmed by the official error-code reference and the server source:
- Error `session_not_found`: "Session to which the API request relates no longer exists. **This can occur if the user has signed out**, or the session entry in the database was deleted in some other way."
- Source: `GET /user` runs `authenticateBearerToken` → `maybeLoadUserOrSession`, which loads the user by `sub` (missing → `user_not_found`) and the session by the JWT's `session_id` (missing → `session_not_found`), then rejects banned users (`user_banned`). All are **HTTP 403** from the Auth server; our `requireUser` maps any non-200 to **401** (docs/13 §5).
- But **only the Auth server checks this.** The sign-out guide: "Access Tokens of revoked sessions remain valid until their expiry time, encoded in the `exp` claim." A JWKS-only check, and PostgREST/RLS, still accept the token until `exp` (≤ 1 h).
- So the design in docs/07 holds: normal console calls accept a signed-out token until it expires; **Approve** (getUser every time) refuses it at once. Example 02 and example 03 both prove this against a mock that models the server.
- Status-code detail: the server returns **403**, not 401, for these. Code must not special-case 401 only (`res.status !== 200` → reject).

## Sign-out scopes
- `global` (**default in JavaScript**): ends all of the user's sessions on every device; other devices fail at their next refresh with "Invalid Refresh Token: Refresh Token Not Found".
- `local`: this session only. `others`: all but this one.
- For a QA team on shared and personal devices, `global` is a reasonable default (losing a phone ends everything). If people complain about being signed out elsewhere, use `signOut({ scope: "local" })` **[lead decision; not in D1–D11]**.
- "Upon sign out, all refresh tokens… are destroyed and the client library removes the session stored in the local storage medium."

## Session lifetime (Sessions guide)
- Access tokens are "usually between 5 minutes and 1 hour"; **default 1 hour** is recommended; "over 1 hour is generally discouraged"; don't go below 5 minutes. docs/07 asks for ≤ 1 h.
- Refresh tokens never expire but are single use. supabase-js refreshes automatically (`autoRefreshToken`), pausing while the tab is hidden.
- Optional controls (**Pro plan or above** for time-box, inactivity timeout and single session per user **[verify on pricing page; the guide doesn't name the plan in the parts read]**): Time-box user sessions, Inactivity timeout, Single session per user. They apply at the next refresh, so the real limit is "the configured timeout plus the JWT expiration time".

## Effects on our checks
| Event | JWKS check (most routes) | getUser (Approve, `getuser` mode) | Role read (PostgREST) |
|---|---|---|---|
| User signs out | accepted until `exp` | **refused** (`session_not_found`) | accepted until `exp` |
| User deleted in dashboard | accepted until `exp` | **refused** (`user_not_found`) | returns `[]` (row cascaded) → `user` → console 403 |
| User banned | accepted until `exp` | **refused** (`user_banned`) | unchanged |
| super_admin demoted | accepted | accepted | **`user` at once** → 403 |
| Factor unenrolled | token keeps `aal2` until refresh ("only after the refresh interval has lapsed") | accepted | unchanged |
