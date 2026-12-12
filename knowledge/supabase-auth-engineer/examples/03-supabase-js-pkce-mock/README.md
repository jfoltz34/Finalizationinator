# Example 03: supabase-js 2.120.0 auth flows (PKCE, Google, reset, MFA, sign-out) against a local mock

**Goal:** show exactly what the `/auth/` page sends with the app's pinned supabase-js, and prove the PKCE, redirect and MFA properties that [docs/11](../../../../docs/11-supabase-auth.md) relies on, without touching the real Supabase project or Google.

**Files:** `mock-auth.mjs` is a small stand-in for Supabase Auth on 127.0.0.1 (random port). It models the behaviour confirmed in docs/03, 04, 08 and 09 of this folder: Site URL fallback for non-listed redirects, single-use 5-minute PKCE codes bound to the S256 challenge, confirm-then-redirect email links, raw-SVG QR codes, one `amr` row per method refreshed on verify, other `aal1` sessions removed on verify, and `session_not_found` after sign-out. `flows.test.mjs` drives `createClient(mockUrl, "sb_publishable_TEST_ONLY", { auth: { flowType: "pkce", detectSessionInUrl: false, … } })` with in-memory storage per "browser".

**Why it's good:**
- Google: `signInWithOAuth` URL is `<supabase>/auth/v1/authorize?provider=google&redirect_to=<exact callback>&code_challenge=…&code_challenge_method=s256`; the callback keeps our `?mode=callback` and appends `&code=`.
- PKCE: the code works once, only in the browser that started the flow, and not after 5 minutes. A foreign `redirectTo` lands on the Site URL.
- Sign-up sends no metadata and returns no session; duplicate sign-ups look the same; an unconfirmed sign-in gives the same error as a wrong password. A confirmation link opened on another device confirms the email, the exchange fails there, and password sign-in works.
- Reset: same answer for unknown emails; the exchange reports `redirectType: "recovery"`.
- MFA: `qr_code` comes back as `data:image/svg+xml;utf-8,<svg…`; a wrong code gives `mfa_verification_failed`; verify gives `aal2` and ends the other `aal1` session; a re-verify 15 minutes later keeps the same `session_id` and moves the single `totp` timestamp forward (step-up).
- Sign-out uses `scope=global`, clears `sb-127-auth-token` from storage, and the old access token gets 403 `session_not_found` from `/auth/v1/user`.
- Every request carries `apikey: sb_publishable_TEST_ONLY` and nothing else.

**Limits:** the mock follows the documented and source-read behaviour; it is not the real server. The live-project checks still open are listed in [docs/11 §10](../../../../docs/11-supabase-auth.md).

**Run:**
```bash
cp -r knowledge/supabase-auth-engineer/examples/03-supabase-js-pkce-mock /tmp/ex03 && cd /tmp/ex03
npm ci && node --test
```

**Verified:** Node 22.23.5, `@supabase/supabase-js` 2.120.0, `jose` 6.3.1: `# tests 14`, `# pass 14`, `# fail 0` (2026-12-12; run 3 times).
