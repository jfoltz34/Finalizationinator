---
name: supabase-auth-flows
description: 'Build the browser sign-in flows with supabase-js and PKCE: sign up with email confirmation, sign in, sign out, password reset, Google sign-in, MFA TOTP enrol and verify, with generic errors and accessible forms. Use when building or reviewing the /auth/ page, src/app/supabase.js or anything that starts or ends a session in the browser.'
---
# Supabase auth flows (browser)

**One client, PKCE, publishable key only. The browser proves who you are; Functions decide what you may do.**

## Client (`src/app/supabase.js`)
- `createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { flowType: 'pkce' } })`. Never the secret or `service_role` key; never a key value in the repo.
- PKCE: the code verifier is stored locally when a flow starts, so the code exchange must happen **in the same browser** that started it. The `?code=` is valid **5 minutes** and **once** ([PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow)).
- Exchange each code exactly once: either let `detectSessionInUrl` (default on) do it, or set it to `false` on `/auth/` and call `exchangeCodeForSession(code)` yourself. Doing both fails the second call **[verify against supabase-js 2.120.0]**.
- Tokens live in localStorage: no `innerHTML` with untrusted data, no third-party scripts, strict CSP (`connect-src 'self' <Supabase origin>`).

## Flows on `/auth/?mode=…`
| mode | Call | Notes |
|---|---|---|
| `signup` | `signUp({ email, password, options: { emailRedirectTo: <origin>/auth/?mode=callback } })` | Email confirmation on; show "check your email" whether or not the address exists |
| `signin` | `signInWithPassword({ email, password })` | Then `mfa.getAuthenticatorAssuranceLevel()`; if `nextLevel` is `aal2` and `currentLevel` is `aal1`, go to `mode=mfa` |
| `forgot` | `resetPasswordForEmail(email, { redirectTo: <origin>/auth/?mode=reset })` | Always show the same confirmation |
| `reset` | after the code exchange: `updateUser({ password })` | Then sign the user in normally |
| `callback` | `signInWithOAuth({ provider: 'google', options: { redirectTo: <origin>/auth/?mode=callback } })` starts it; the callback exchanges the code | Google is a top-level navigation, never a popup or iframe |
| `mfa` | enrol: `mfa.enroll({ factorType: 'totp' })` → show `totp.qr_code` and `totp.secret`; verify: `mfa.challenge({ factorId })` → `mfa.verify({ factorId, challengeId, code })` | Verifying promotes the session to `aal2` and signs out other sessions ([mfa.enroll](https://supabase.com/docs/reference/javascript/auth-mfa-enroll)) |
| — | `signOut()` | Clear in-memory state; the SW never cached `/api/**` |

- Every `redirectTo` / `emailRedirectTo` must be on the project's Redirect URLs list, else Supabase falls back to the Site URL ([Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls), [Passwords](https://supabase.com/docs/guides/auth/passwords)). The owner sets these in the dashboard; we document them.
- MFA is enforced from day one for console use: a super_admin without a verified factor is sent to enrol.

## Errors: no account enumeration
- Sign-in failure: "Email or password is incorrect." Sign-up, forgot: one neutral "If that address can be used, we've sent an email." Never echo Supabase's raw error text.
- Rate-limit or network errors: "Something went wrong. Try again in a minute."

## Accessible forms (WCAG 2.2 AA)
- Visible `<label>` per field; `autocomplete="email"`, `current-password`, `new-password`, `one-time-code` (TOTP, `inputmode="numeric"`).
- Allow paste and password managers (3.3.8). Errors in an `aria-live="polite"` region and linked with `aria-describedby`; focus the first invalid field.
- QR code has a text alternative: the secret shown as copyable text.

## Calling Functions
- `src/app/api.js` adds `Authorization: Bearer <session.access_token>` (from `getSession()`), `Content-Type: application/json` on POSTs. 401 → `/auth/?mode=signin`; 403 → "You don't have access to this." Page guards are UX only.
