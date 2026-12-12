---
name: supabase-token-verification
description: 'Verify Supabase access tokens and roles in Netlify Functions: requireUser (JWKS with getUser fallback), requireRole with a fresh profiles.role read, aal2 for console endpoints, 401 vs 403, and the approve-time recheck. Use when writing or reviewing any function''s auth check, netlify/functions/_lib auth helpers, or the Approve path.'
---
# Supabase token verification (Functions)

**Every request: `requireUser(req)` then `requireRole(ctx, ...)`. Only `GET /api/health` skips them. Role comes from the database, never from the token.**

## requireUser(req) → ctx `{ userId, aal, jwt }`
1. Read `Authorization: Bearer <jwt>`. Missing or malformed → **401**. No cookies.
2. Verify per `SUPABASE_JWT_VERIFY` (`auto` default | `jwks` | `getuser`):
   - **JWKS**: `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`; algorithms allow-list `ES256`, `RS256` only (reject `HS256` and `none`); `iss` = `${SUPABASE_URL}/auth/v1`; `aud` = `authenticated`; `exp` checked ([JWTs](https://supabase.com/docs/guides/auth/jwts), [Signing keys](https://supabase.com/docs/guides/auth/signing-keys)). Cache the key set per instance; refetch once on unknown `kid`.
   - **getUser**: `GET ${SUPABASE_URL}/auth/v1/user` with `apikey: SUPABASE_PUBLISHABLE_KEY` and the user's Bearer token; non-200 → 401 (endpoint path [verify] against the Auth API reference). This is a round trip to Auth on every call; it can also catch a deleted user, whose JWT otherwise stays valid until expiry ([User management](https://supabase.com/docs/guides/auth/managing-user-data), [getClaims](https://supabase.com/docs/reference/javascript/auth-getclaims)).
   - **auto**: JWKS if the key set holds asymmetric keys, else getUser.
3. `userId` = `sub`; `aal` = the `aal` claim (absent means `aal1`, [MFA](https://supabase.com/docs/guides/auth/auth-mfa)).
4. Any verification error → **401** with a generic body. Log the reason server-side, never the token.

## requireRole(ctx, ...roles, { aal2 })
- Read `GET ${SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.<userId>` with `apikey: SUPABASE_PUBLISHABLE_KEY` and `Authorization: Bearer <jwt>`. RLS returns only the caller's own row. No row → treat as `user`.
- Never read role from `app_metadata`, `user_metadata` or any claim.
- Role not allowed → **403**. Console endpoints (`/api/agents*`, `/api/jobs*`, `/api/proposals*`, `/api/audit`) need `super_admin` **and** `aal === 'aal2'`; lower AAL → **403** with `{ error: "mfa_required" }` so the UI can send the user to `/auth/?mode=mfa`.
- `REQUIRE_AAL2=false` is break-glass only: allow aal1 but write an audit warning on every console request.

## 401 vs 403
| Case | Status |
|---|---|
| No/invalid/expired token, bad signature, wrong iss/aud/alg | 401 |
| Valid token, wrong role | 403 |
| Valid token, super_admin, aal1 | 403 `mfa_required` |

## Approve recheck (click time)
1. `requireUser` **plus** a getUser call, whatever the mode.
2. Fresh `profiles.role` read; `super_admin` and `aal2`.
3. Then POST + JSON + `Origin` check, `contentHash`, path allow-list, base commit; refuse unless `CONTEXT === "production"` (or the test-only `ALLOW_TEST_APPROVE=1` with `GITHUB_API_URL`).
4. Commit trailer `Approved-by: supabase-user <uuid>`; audit `userId` and role.

## Never
- Never use the secret key, `service_role` key or JWT secret, even as a fallback. Never log or echo a token.

## Tests (mock Supabase on port 54321)
Expired, wrong `iss`, wrong `aud`, `alg: HS256`, `alg: none`, unknown `kid`, missing header, `user` on a console route (403), super_admin at aal1 (403), getUser 401 at approve, role downgraded between proposal and approve (403).
