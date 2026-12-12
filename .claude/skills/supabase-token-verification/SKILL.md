---
name: supabase-token-verification
description: 'Verify Supabase access tokens and roles in Netlify Functions: requireUser (JWKS with getUser fallback), requireRole with a fresh profiles.role read, aal2 for console endpoints, requireStepUp at Approve, 401 vs 403 vs 503, and the approve-time recheck. Use when writing or reviewing any function''s auth check, netlify/functions/_lib auth helpers, or the Approve path.'
---
# Supabase token verification (Functions)

**Every request: `requireUser(req)` then `requireRole(user, roles, opts)`. Only `GET /api/health` skips them. Role comes from the database, never from the token. Fail closed.** Contract: [docs/13 §auth](../../../docs/13-app-contract.md); controls: [docs/07](../../../docs/07-agent-console-security.md) SEC-AUTH-01..11, SEC-APPR-02..04.

## requireUser(req, { forceGetUser? }) → `{ userId, aal, amr, token }`
1. Header exactly `Authorization: Bearer <jwt>`; never read a token from query or body. Before any network call: 3 base64url segments, **≤ 8 KB**, header `alg` ∈ {`ES256`, `RS256`}, `typ` absent or `JWT`. Else **401** `unauthorized`.
2. Verify per `SUPABASE_JWT_VERIFY` (`auto` default | `jwks` | `getuser`; any other value → **503** `config_error`):
   - **jwks**: `createRemoteJWKSet(new URL(SUPABASE_URL + "/auth/v1/.well-known/jwks.json"))` at module scope (cache ≤ 10 min; unknown `kid` → at most 1 refetch per 60 s). `jwtVerify(token, jwks, { algorithms: ["ES256","RS256"], issuer: SUPABASE_URL + "/auth/v1", audience: "authenticated", clockTolerance: 30 })`. `sub` is a UUID; `role` claim is `"authenticated"`. Ignore `jku`/`jwk`/`x5u`/`x5c` and `oct` keys. Empty JWKS in this mode → **503** `auth_unavailable` ([JWTs](https://supabase.com/docs/guides/auth/jwts), [Signing keys](https://supabase.com/docs/guides/auth/signing-keys)).
   - **getuser**: `GET SUPABASE_URL + "/auth/v1/user"` with `apikey: SUPABASE_PUBLISHABLE_KEY` and the Bearer token, timeout 5 s. Valid only on 200 **and** `id === sub` (docs/07 [S2]). Then read `aal`, `amr`, `exp` from the payload.
   - **auto**: jwks when the key set has ≥ 1 ES256/RS256 key, else getuser.
   - **HS256 is final: refused** at step 1, before any network call, in every mode; we never hold the JWT secret. So rotating the project to asymmetric JWT signing keys (ES256) is a **go-live prerequisite**: on legacy HS256 every request is 401 (owner checklist, [docs/11](../../../docs/11-supabase-auth.md)).
3. `forceGetUser` (Approve) adds a getUser call to whichever mode ran.
4. `aal` missing = `aal1`; `amr` missing = `[]` ([MFA](https://supabase.com/docs/guides/auth/auth-mfa)).
5. Bad token → 401; Auth/JWKS unreachable or timeout → 503 `auth_unavailable`. Log the reason, never the token.

## requireRole(user, roles, { aal?, strictAal? })
- `GET SUPABASE_URL + "/rest/v1/profiles?id=eq.<userId>&select=id,role"` with `apikey: SUPABASE_PUBLISHABLE_KEY`, `Authorization: Bearer <user.token>`, `Accept: application/json`, timeout 3 s. RLS returns only the caller's row. Never cache.
- Accept only 200 with **exactly one** row, `row.id === userId`, `role` ∈ {`user`,`super_admin`}. **Missing row**, 2+ rows or unknown role → **403** `forbidden_role`.
- PostgREST 401 → 401 `unauthorized`. Any other non-200, network error or timeout → **503** `auth_unavailable`. Never allow on error.
- Never read role from `app_metadata`, `user_metadata` or any claim.
- Order: role first (`forbidden_role`), then AAL: `aal: "aal2"` and `user.aal !== "aal2"` → **403** `mfa_required`.
- Console routes (`/api/agents*`, `/api/jobs*`, `/api/proposals*`, `/api/audit`): `["super_admin"]`, `aal: "aal2"`. Break-glass only when `REQUIRE_AAL2` is exactly the string `false` and not `strictAal`; it audits every request.

## requireStepUp(user, { maxAgeSeconds: 600 })
- On **every** Approve: some `amr` entry has `method === "totp"` and `timestamp ≥ now − 600` s, else **403** `step_up_required`. This stops same-origin script from approving silently (docs/07 T8, SEC-APPR-04).
- `mfa.verify` inside an aal2 session refreshes the `totp` `amr` timestamp (Auth server source, B1; live check V1 **[verify]**). If V1 fails, report it; don't work around it.

## Status codes
| Case | Status / code |
|---|---|
| No/malformed/oversized token, bad signature, wrong iss/aud/alg/role claim, expired (beyond 30 s skew), getUser non-200 (including 403 `session_not_found` for a signed-out token) or `id ≠ sub` | 401 `unauthorized` |
| Wrong role, or no / ambiguous profile row | 403 `forbidden_role` |
| Role OK, aal1 on an aal2 route | 403 `mfa_required` |
| Approve without fresh TOTP (≤ 600 s) | 403 `step_up_required` |
| JWKS, getUser or profiles read failed or timed out | 503 `auth_unavailable` |
| Bad `SUPABASE_JWT_VERIFY` | 503 `config_error` |

## Approve order
`requireUser(req, { forceGetUser: true })` → `requireRole(user, ["super_admin"], { aal: "aal2", strictAal: true })` → `requireStepUp(user)` → POST + JSON + `Origin` → `contentHash`, allow-list, base commit → refuse unless `CONTEXT === "production"` (or test-only `ALLOW_TEST_APPROVE=1` with `GITHUB_API_URL`). Trailer `Approved-by: supabase-user <uuid>`; audit `userId` and role.

## Never
Never use the secret key, `service_role` key or JWT secret, even as a fallback. Never log or echo a token.

## Tests (mock Supabase on port 54321)
Expired (and within 30 s skew), wrong `iss`/`aud`, `alg: HS256`/`none`, 9 KB token, unknown `kid`, empty JWKS in `jwks` mode, missing header, getUser 200 with `id ≠ sub`, profiles `[]` / 2 rows / 500 / timeout, `user` on a console route, super_admin at aal1, Approve with `totp` amr 601 s old or absent, role downgraded between proposal and approve.
