# Example 02: verifying Supabase access tokens with jose (JWKS, getUser, auto) and the step-up check

**Goal:** a readable reference for `requireUser` in `netlify/functions/_lib/auth.mts` ([docs/13 §5](../../../../docs/13-app-contract.md), [docs/07 SEC-AUTH-01..05](../../../../docs/07-agent-console-security.md)) and `requireStepUp` (SEC-APPR-04). B2 writes the real code; this shows each rule working.

**Files:** `verify.mjs` exports `preflight`, `makeJwks`, `verifyWithJwks`, `verifyWithGetUser`, `verifyAuto`, `hasRecentTotp`, `AuthError`. `verify.test.mjs` starts a local HTTP server (port picked at random on 127.0.0.1) that serves a JWKS and models `GET /auth/v1/user` (200 for a live session, 403 `session_not_found` after sign-out), and signs test tokens with freshly generated ES256/RS256 keys. No real key, project or token is used.

**Why it's good** (see [docs/05](../../docs/05-jwts-signing-keys-jwks.md), [docs/08](../../docs/08-sessions-and-sign-out.md), [docs/09](../../docs/09-mfa-totp-aal-amr.md)):
- Shape checks before any network: Bearer only, ≤ 8 KB, 3 base64url parts, `alg` ∈ ES256/RS256, `typ` JWT or absent. `none` and HS256 are refused with no fetch (D16).
- JWKS mode verifies ES256/RS256 only, with `iss`, `aud = authenticated`, 30 s skew, `sub` UUID and `role = authenticated`. An attacker key with a known `kid`, `jku`/`jwk` headers and an `oct` key in the set are all refused. An unknown `kid` → 401; a rotated key is picked up.
- `auto` verifies ES256/RS256 locally and never calls getUser for them; HS256 is refused in every mode (D16: rotating to ES256 is a go-live requirement).
- getUser mode: a signed-out session's token is refused even though JWKS still accepts it; Supabase unreachable → 503, not 401.
- Step-up: newest `totp` `amr` entry ≤ 600 s old; string-format or missing `amr` fails closed; future timestamps beyond skew fail.

**Run:**
```bash
cp -r knowledge/supabase-auth-engineer/examples/02-jwks-verify /tmp/ex02 && cd /tmp/ex02
npm ci && node --test
```

**Verified:** Node 22.23.5, `jose` 6.3.1: `# tests 27`, `# pass 27`, `# fail 0` (2026-12-12).
