Source: https://supabase.com/docs/guides/auth/jwts
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/jwts.mdx (repo commit 6cf74b7e)
Source: https://supabase.com/docs/guides/auth/signing-keys
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/signing-keys.mdx
Source: https://supabase.com/docs/guides/auth/jwt-fields
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/jwt-fields.mdx
Source: `jose` 6.3.1 type definitions (`dist/types/jwks/remote.d.ts`) and `dist/webapi/jwks/local.js`
Read on: 2026-12-12

# JWTs, signing keys and JWKS verification

Applies to: `requireUser` in `netlify/functions/_lib/auth.mts` (docs/13 §5), `SUPABASE_JWT_VERIFY` (D1), docs/07 SEC-AUTH-01..05. Worked code: [examples/02](../examples/02-jwks-verify/).

## Answer first
1. JWKS endpoint: `GET https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`. It returns only **public asymmetric keys**; "this endpoint **does not return any keys** if you are not using asymmetric JWT signing keys."
2. Cache: the Supabase edge caches the JWKS for **10 minutes**; client libraries may cache another 10. "Make sure that you do not cache this data for longer in your application." The multi-level cache "is cleared every 20 minutes". So a revoked key may still verify for up to ~20 min in a JWKS-only check; Supabase's own products "do not rely on this cache". The Approve-time getUser call closes that gap for Approve.
3. HS256 (legacy shared secret) projects: "we recommend always verifying a user access token directly with the Auth server": `GET /auth/v1/user` with `apikey: <publishable key>` and `Authorization: Bearer <JWT>`; "If the server responds with HTTP 200 OK, the JWT is valid, otherwise it is not." Do this "within the same geographical region" if you can; it is slow otherwise.
4. Algorithms: **ES256** (P-256, recommended), **RS256** (RSA 2048), EdDSA "coming soon", HS256 "**Not recommended for production**". Our allow-list for local verification: ES256, RS256.
5. Migration (owner, dashboard **JWT signing keys** page): *Migrate JWT secret* imports the legacy secret and creates a **standby** asymmetric key → *Rotate keys* → wait (access-token expiry + 15 min, so **≥ 1 h 15 min** at the default 1 h) → revoke the legacy secret. "This process does not cause downtime." Rotate at least once a year.
6. After migrating, the JWT secret **cannot be extracted** any more ("no one in your organization is able to impersonate your users"). That fits ADR-006.

## Claims (JWT Claims Reference)
| Claim | Present | Our use |
|---|---|---|
| `iss` | always | must equal `${SUPABASE_URL}/auth/v1` |
| `aud` | always (`string` or `string[]`) | must be or contain `authenticated` |
| `exp`, `iat` | always | `exp` checked, 30 s skew (docs/13 §5) |
| `sub` | always | user id (UUID) → `userId` |
| `role` | always | must be `authenticated` (rejects `anon`, `service_role`) |
| **`aal`** | **always** ("Required claims… always present… cannot be removed") | `aal1`/`aal2`; we still treat absent as `aal1` because the MFA guide says "JWTs without an `aal` claim are at the `aal1` level" |
| `session_id` | always | ties the token to a row in `auth.sessions` (note 08) |
| `email`, `phone`, `is_anonymous` | listed as required | `email` only for `/api/me` display |
| `amr` | **optional** | step-up at Approve (note 09) |
| `app_metadata`, `user_metadata` | optional | **never** used for authorization |

- auth-js types (`RequiredClaims`) agree: `aal` is required; `amr?: AMREntry[] | string[]` (string form only through a custom access token hook).

## jose 6.3.1 facts used
- `createRemoteJWKSet(url, { timeoutDuration, cooldownDuration, cacheMaxAge })` are real option names (checked in the type file). Defaults: timeout 5 s, cooldown 30 s, cacheMaxAge 10 min. We set 3 s / 60 s / 10 min.
- Key selection filters by `kty` for the header's `alg` and by `kid`, `use: "sig"` and `key_ops` (`local.js`), so an `oct` key in the set is never used for ES256/RS256. Header `jku`/`jwk`/`x5u` are not followed when a key set is passed. Both are tested in example 02.

## Our verification modes (D1, docs/13 §5)
- `jwks`: local verify, ES256/RS256 only.
- `getuser`: `/auth/v1/user`, 200 **and** `id === sub`.
- `auto` (default): an ES256/RS256 token is verified locally against the JWKS; getUser is the fallback only when the JWKS holds no ES256/RS256 key.
- **HS256 is refused before any network call in every mode (decision D16, docs/decisions.md).** Supabase's own advice for HS256 projects is to ask the Auth server (point 3 above), but we chose not to accept HS256 at all. So **rotating the project to an ES256 signing key is a hard go-live requirement**: with the legacy secret still in use, every API request returns 401 (docs/11 §10 V8 **[verify on the live project]**). Example 02 tests this.
