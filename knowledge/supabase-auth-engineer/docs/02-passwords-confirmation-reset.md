Source: https://supabase.com/docs/guides/auth/passwords
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/passwords.mdx (repo commit 6cf74b7e)
Source: https://supabase.com/docs/guides/auth/password-security
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/password-security.mdx
Source: https://supabase.com/docs/guides/auth/general-configuration
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/general-configuration.mdx
Source: https://supabase.com/docs/reference/javascript/auth-signup and https://supabase.com/docs/guides/auth/auth-identity-linking (via `mcp__Supabase__search_docs`)
Source: Auth server `internal/api/verify.go`, https://github.com/supabase/auth (commit 3272cc4d)
Read on: 2026-12-12

# Passwords: sign-up, email confirmation, reset

Applies to: `/auth/?mode=signup|signin|forgot|reset|callback` (docs/13 §1.2), docs/07 SEC-AUTH-11/13.

## Answer first
1. **Confirm Email** on: "Users will need to confirm their email address before signing in for the first time." `signUp` then returns **no session**.
2. `signUp` "has support for PKCE via email signups. **The PKCE flow cannot be used when autoconfirm is enabled.**" Email confirmation must stay on.
3. No account enumeration from Supabase:
   - `signUp`: "if a user account exists in the system you may get back an error message that attempts to hide this information" (JS reference). Signing up with an email already used by Google returns "an obfuscated user response with no verification email sent" (Identity Linking FAQ).
   - `resetPasswordForEmail`: "doesn't reveal whether an account exists… When no user is associated with the address, Supabase Auth won't send an email, though the method still returns without an error."
   - Our UI still shows one fixed message for each form and never Supabase's text (skill `supabase-auth-flows`).
4. **What the email link does under PKCE (from server source, `verify.go`):** `/auth/v1/verify` **first confirms the user** (`signupVerify` / `recoverVerify` → `user.Confirm`), **then** issues a PKCE auth code and redirects to `redirect_to?…&code=…`. So a link opened on another device still confirms the email; only the code exchange fails there (no code verifier). The callback page must then say "Email confirmed. Sign in to continue." Tested in example 03.
5. The guide's PKCE examples use a custom email template with `token_hash` and a **server** route (`/auth/confirm` + `verifyOtp`). We have no auth server route, so we keep the **default template** (`{{ .ConfirmationURL }}`), and the browser exchanges `?code=` with `exchangeCodeForSession`. Don't switch templates without changing the flow.
6. Reset flow: `resetPasswordForEmail(email, { redirectTo: <origin>/auth/?mode=reset })` → email link → `/auth/?mode=reset&code=…` → `exchangeCodeForSession(code)` (supabase-js marks it `redirectType: "recovery"` because the stored verifier ends in `/recovery`) → `updateUser({ password })`.

## Password strength (Password security guide)
- "Set a large minimum password length. Anything less than 8 characters is not recommended." docs/07 SEC-AUTH-12 asks the owner for **≥ 12**.
- Required character classes are optional; NIST-style length is our choice (no forced classes) **[lead may change]**.
- **Leaked password protection** (HaveIBeenPwned) "is available on the **Pro Plan** and above". On Free it is not available (D2).
- **Require reauthentication when changing password**: if on, a password change needs a session created in the last 24 h or a `reauthenticate()` nonce. Our reset flow changes the password right after the recovery exchange, whose session is brand new, so it still works.

## General configuration (dashboard: Authentication → Sign In / Providers)
- **Allow new users to sign up**: on (D3 default). Turning it off stops self-signup with no code change.
- **Confirm Email**: on.
- **Allow anonymous sign-ins**: **off** (docs/07 SEC-AUTH-12).
- **Allow manual linking**: off (we don't use `linkIdentity`).

## Google and email with the same address
- Automatic identity linking: a Google sign-in whose email matches an existing user is linked to that user. To stop pre-account takeover, Auth "will remove any other unconfirmed identities linked to an existing user" (Identity Linking guide). Effect for us: one `auth.users` row, one `profiles` row, one role, whichever way the person signs in.
