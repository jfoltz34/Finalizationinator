---
name: supabase-auth-flows
description: 'Build the browser sign-in flows with supabase-js and PKCE: sign up with email confirmation, sign in, sign out, password reset, Google sign-in, MFA TOTP enrol and verify, with generic errors and accessible forms. Use when building or reviewing the /auth/ page, src/app/supabase.js or anything that starts or ends a session in the browser.'
---
# Supabase auth flows (browser)

**One client, PKCE, publishable key only. The browser proves who you are; Functions decide what you may do.**

## Client (`src/app/supabase.js`)
- `createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: false } })`. Never the secret or `service_role` key; never a key value in the repo.
- PKCE: the code verifier is stored locally when a flow starts, so the code exchange must happen **in the same browser** that started it. The `?code=` is valid **5 minutes** and **once** ([PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow)).
- `detectSessionInUrl` defaults to `true`; we set it to `false` and call `exchangeCodeForSession(code)` ourselves on `mode=callback`/`reset`, so each code is exchanged exactly once (knowledge/supabase-auth-engineer, B1).
- Right after the exchange, `history.replaceState(null, '', location.pathname + '?mode=' + mode)` so the `code` never stays in the URL, history or `Referer` (docs/07 SEC-AUTH-11).
- Tokens live in localStorage, so: build the DOM with `createElement` + `textContent` only, never `innerHTML`/`outerHTML`/`insertAdjacentHTML`. The CSP sets `require-trusted-types-for 'script'`, so an HTML sink throws in Chromium. No third-party scripts; `connect-src 'self' <Supabase origin>`.

## Redirects and `next`
- `redirectTo` / `emailRedirectTo` = `location.origin` + a fixed path (`/auth/?mode=callback`, `/auth/?mode=reset`); never built from a parameter.
- `next` is honoured only if it **exactly equals** one of `/`, `/agents/`, `/how-it-works/`, `/resources/`, `/guide/`; anything else (`https://evil.example`, `//evil.example`, `/\evil.example`) becomes `/` ([docs/13](../../../docs/13-app-contract.md), docs/07 ABUSE-16).
- A redirect's `error`/`error_description` is shown with `textContent`, ≤ 200 chars.

## Flows on `/auth/?mode=…`
| mode | Call | Notes |
|---|---|---|
| `signup` | `signUp({ email, password, options: { emailRedirectTo: <origin>/auth/?mode=callback } })` | Email confirmation on; show "check your email" whether or not the address exists |
| `signin` | `signInWithPassword({ email, password })` | Then `mfa.getAuthenticatorAssuranceLevel()`; if `nextLevel` is `aal2` and `currentLevel` is `aal1`, go to `mode=mfa` |
| `forgot` | `resetPasswordForEmail(email, { redirectTo: <origin>/auth/?mode=reset })` | Always show the same confirmation |
| `reset` | after the code exchange: `updateUser({ password })` | Then sign the user in normally |
| `callback` | `signInWithOAuth({ provider: 'google', options: { redirectTo: <origin>/auth/?mode=callback } })` starts it; the callback exchanges the code | Google is a top-level navigation, never a popup or iframe |
| `mfa` | enrol: `mfa.enroll({ factorType: 'totp' })` → show `totp.qr_code` and `totp.secret`; verify: `mfa.challenge({ factorId })` → `mfa.verify({ factorId, challengeId, code })` | Verifying promotes the session to `aal2` and ends the user's other `aal1` sessions ([mfa.enroll](https://supabase.com/docs/reference/javascript/auth-mfa-enroll)) |
| — | `signOut({ scope: 'global' })`, local fallback | Clear `sessionStorage` and in-memory state, go to `/`; the SW never cached `/api/**` |

- Every `redirectTo` / `emailRedirectTo` must be on the project's Redirect URLs list, else Supabase falls back to the Site URL ([Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls), [Passwords](https://supabase.com/docs/guides/auth/passwords)). The owner sets these in the dashboard; we document them.
- MFA is enforced from day one for console use: a super_admin without a verified factor is sent to enrol.

## Step-up at Approve (every Approve)
- The Approve dialog asks for a fresh TOTP code: `mfa.challenge({ factorId })` → `mfa.verify({ factorId, challengeId, code })`, then sends Approve with the **refreshed** session's access token. The server requires a `totp` `amr` entry ≤ 600 s old (403 `step_up_required` otherwise; skill `supabase-token-verification`).
- On `step_up_required`, keep the dialog open and ask again; never retry silently. Code field: labelled, `autocomplete="one-time-code"`, `inputmode="numeric"`, focus moved into the dialog and returned on close.
- Re-verifying inside an aal2 session refreshes the `amr` `totp` timestamp (Auth server source, B1); the live check is V1 in [docs/11](../../../docs/11-supabase-auth.md) **[verify V1]**.

## Errors: no account enumeration
- Sign-in failure: "Email or password is incorrect." Sign-up, forgot: one neutral "If that address can be used, we've sent an email." Never echo Supabase's raw error text.
- Rate-limit or network errors: "Something went wrong. Try again in a minute."

## Accessible forms (WCAG 2.2 AA)
- Visible `<label>` per field; `autocomplete="email"`, `current-password`, `new-password`, `one-time-code` (TOTP, `inputmode="numeric"`).
- Allow paste and password managers (3.3.8). Errors in an `aria-live="polite"` region and linked with `aria-describedby`; focus the first invalid field.
- QR code has a text alternative: the secret shown as copyable text.

## Calling Functions
- `src/app/api.js` adds `Authorization: Bearer <session.access_token>` (from `getSession()`), `Content-Type: application/json` on POSTs. 401 → `refreshSession()` once and retry once, then `/auth/?mode=signin&next=<page>`; 403 `mfa_required` → `/auth/?mode=mfa&next=<page>`; 403 `step_up_required` → back to the caller (Approve dialog); other 403 → "You're not allowed to do this." Page guards are UX only.
