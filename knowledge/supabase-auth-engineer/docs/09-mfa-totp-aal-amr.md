Source: https://supabase.com/docs/guides/auth/auth-mfa
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/auth-mfa.mdx (repo commit 6cf74b7e)
Source: https://supabase.com/docs/guides/auth/auth-mfa/totp
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/auth-mfa/totp.mdx
Source: auth-js 2.120.0 (`GoTrueClient.js` `_enroll`, `_getAuthenticatorAssuranceLevel`; `lib/types.d.ts` `AMREntry`, `AuthMFAEnrollTOTPResponseFields`)
Source: Auth server `internal/api/mfa.go` (`verifyTOTPFactor`), `internal/api/token.go` (`updateMFASessionAndClaims`), `internal/models/amr.go` (`AddClaimToSession`), `internal/models/sessions.go` (`CalculateAALAndAMR`, `InvalidateSessionsWithAALLessThan`), `internal/tokens/service.go`, https://github.com/supabase/auth (commit 3272cc4d)
Read on: 2026-12-12

# MFA: TOTP, AAL and AMR

Applies to: `/auth/?mode=mfa`, console `aal2` (D4/L-10), step-up at Approve (D8, docs/07 SEC-APPR-04, docs/13 §4.9). Worked code: examples 02 (step-up check) and 03 (enrol, verify, re-verify).

## Answer first
1. **AAL:** `aal1` = one factor (password or OAuth); `aal2` = a second factor verified. "JWTs without an `aal` claim are at the `aal1` level."
2. **TOTP MFA "is free to use and is enabled on all Supabase projects by default."** The owner checks that Authentication → Multi-Factor has TOTP enrolment and verification enabled. "Verification Disabled" switches off challenge **and** verify.
3. Enrol: `mfa.enroll({ factorType: "totp" })` → show the QR **and** the secret as text → `mfa.challenge` → `mfa.verify`. Success upgrades the session to `aal2`. Sign-in for an enrolled user: `getAuthenticatorAssuranceLevel()`; `currentLevel: aal1, nextLevel: aal2` → ask for the code.
4. Unenrolling downgrades to `aal1` "only after the refresh interval has lapsed"; call `refreshSession()` for an immediate downgrade.

## Routed question 3: TOTP QR code format
- **The server returns raw SVG markup** in `totp.qr_code`. **supabase-js 2.120.0 prefixes it** with `data:image/svg+xml;utf-8,` before returning (`GoTrueClient.js`: ``data.totp.qr_code = `data:image/svg+xml;utf-8,${data.totp.qr_code}` ``). So the app sets `<img src>` to that string; the TOTP guide's example does the same.
- CSP: **`img-src 'self' data:`** is needed and sufficient (SEC-HDR-01 already has it). Never insert the SVG as HTML (`innerHTML`): an `<img>` keeps any script in it inert.
- Also returned: `totp.secret` (show as copyable text for people who can't scan, WCAG) and `totp.uri` (`otpauth://totp/<issuer>:<email>?secret=…&issuer=…`). auth-js says "Avoid logging this value to the console" for all three. Never send them to our Functions or the audit log.

## Routed question 2: does a TOTP re-verify in an existing aal2 session give a fresh `amr` entry?
**Yes. The timestamp is refreshed, and the token is re-issued for the same session.** From the server source (the docs don't say it outright):
- `verifyTOTPFactor` → `updateMFASessionAndClaims(…, TOTPSignIn)` → `AddClaimToSession`, which is `INSERT … ON CONFLICT (session_id, authentication_method) DO UPDATE SET updated_at = now()`. There is **one row per method per session**; a re-verify **updates** the `totp` row's time rather than adding a second entry.
- It then issues a **new access token** (and refresh token) for the **same `session_id`**. `CalculateAALAndAMR` builds `amr` from those rows with `timestamp = updated_at` (Unix seconds), "ordered most-recent first".
- A token **refresh** does not add an `amr` row (`TokenRefresh` re-uses the stored rows), so refreshing doesn't make an old TOTP look fresh, and doesn't push it out of first place either.
- Result for D8: after the Approve dialog's `challenge` + `verify`, the new token's newest `totp` entry has a timestamp of "now", and `requireStepUp` (newest `totp` entry ≤ 600 s old, docs/13 §4.9) passes. Example 03 shows the same session id, one `totp` entry and an updated timestamp; example 02 tests the check.
- Edge cases: `amr` timestamps are whole seconds, and the server's sort isn't stable, so a password and a TOTP in the same second tie. A rule of "newest `totp` entry" (docs/13) is unaffected; a rule of "`amr[0]` must be totp" (the lead's wording) could fail closed on such a tie. A **string-format `amr`** (RFC 8176, only from a custom access token hook) has no timestamps, so step-up fails closed. We configure no such hook.
- Hosted Supabase runs a released Auth version, not necessarily this commit: **[verify]** once on the live project by decoding two tokens before and after a re-verify (owner or QA; no secrets involved).

## Other effects of verify (source)
- `InvalidateSessionsWithAALLessThan(user, "aal2")`: a successful verify **deletes that user's other sessions that are below `aal2`**. Other `aal2` sessions stay. (Skill `supabase-auth-flows` says "signs out other sessions"; more precisely, "other aal1 sessions".)
- The refresh-token counter is bumped by 2, so an old `aal1` refresh token can't mint `aal2` tokens.
- MFA challenge and verify are rate-limited per IP: **15 requests/minute, burst 30**, not configurable (note 10).

## The `amr` claim (MFA guide FAQ)
"Access tokens issued by Supabase Auth contain an `amr`… array of objects… **ordered most recent method first**." Example: `[{"method":"totp","timestamp":1666086056},{"method":"password","timestamp":1666085924}]`. Methods include `password`, `oauth`, `otp`, `totp`, `recovery`, `email/signup`, `token_refresh`, `anonymous` (JWT Claims Reference); auth-js also lists `mfa/totp`, `mfa/phone`, `mfa/webauthn`, `mfa/recovery_code`. The server writes **`totp`** for app-authenticator verifies (`TOTPSignIn.String()`).
