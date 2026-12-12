---
name: release-signoff
description: Decide whether a change or release is ready, and know how to roll back. Use before telling the lead something is done, after an Approve deploy, or when a production problem appears.
---
# Release sign-off and rollback

Before calling something done:
- All CI checks green; new behaviour has tests; accessibility and security checks for touched areas pass.
- Docs/ADRs updated; `[verify]` items either verified or listed as risks.
- Credentials in date: `GITHUB_TOKEN` (≤ 90 days), `DATAWEB_TOKEN` (6 months).
- Auth go-live prerequisites (owner, [docs/11](../../../docs/11-supabase-auth.md)): migration applied; asymmetric JWT signing keys (ES256) active, since HS256 tokens are refused (every request 401 otherwise); exact redirect URLs; MFA TOTP on; first super_admin enrolled TOTP, then promoted and logged; no forbidden env name set; `REQUIRE_AAL2` not `false`.

After an Approve (straight to production, [ADR-001](../../../docs/decisions.md)):
- Confirm the Netlify deploy succeeded and smoke-test: home loads, sign-in works (email and Google), `/api/me` returns the right role, the console lists agents for a super_admin at aal2 and returns 403 for a `user`, one API lookup.
- If anything is wrong: **Netlify → Deploys → previous deploy → Publish deploy** (instant), then `git revert <sha>` on `main`, then find the cause.

Report in the hand-off block: what was checked, results, open risks.
