Source: https://supabase.com/docs/guides/auth/sessions/pkce-flow
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/sessions/pkce-flow.mdx (repo commit 6cf74b7e)
Source: supabase-js / auth-js **2.120.0** as installed in this repo (`node_modules/@supabase/auth-js/dist/module/GoTrueClient.js`, `lib/types.d.ts`, `lib/helpers.js`; `node_modules/@supabase/supabase-js/dist/index.mjs`)
Source: JS reference pages via `mcp__Supabase__search_docs`: https://supabase.com/docs/reference/javascript/auth-signup, …/auth-signinwithpassword, …/auth-mfa-verify, …/auth-mfa-challenge, …/auth-getuser, …/auth-getclaims
Read on: 2026-12-12

# PKCE flow and the supabase-js auth API (2.120.0)

Applies to: `src/app/supabase.js`, `src/pages/auth/**`, `src/app/api.js` (docs/13 §1). Worked code: [examples/03](../examples/03-supabase-js-pkce-mock/).

## Answer first
1. PKCE: after verification Auth redirects to `…?code=<…>`. "The code has a validity of **5 minutes** and can only be exchanged for an access token **once**."
2. "The code verifier is created and stored locally when the Auth flow is first initiated. That means the code exchange must be initiated on the **same browser and device** where the flow was started."
3. Two flows started in one browser before either finishes (for example Google in two tabs): the later verifier overwrites the earlier, and the first flow's exchange fails. The fix (`experimental.appendPkceFlowIdToRedirects`) is experimental; we don't use it. The UI just says "Start again".
4. **`detectSessionInUrl` defaults to `true` and `flowType` defaults to `'implicit'`** (auth-js `DEFAULT_OPTIONS`). We set `flowType: 'pkce'`.
5. With `detectSessionInUrl: true`, client initialisation **already exchanges `?code=`** when a code verifier is stored, then deletes `code` from the URL and fires `SIGNED_IN` or `PASSWORD_RECOVERY`. A later `exchangeCodeForSession(code)` would then fail (code used, verifier removed). So pick **one**:
   - (a) the client on `/auth/` has `detectSessionInUrl: false` and the page calls `exchangeCodeForSession(code)` once, then `history.replaceState` to drop `code` (docs/13 §1.2 describes this), **or**
   - (b) keep the default and wait for `onAuthStateChange` (`SIGNED_IN` / `PASSWORD_RECOVERY`).
   docs/13 assumes (a). `src/app/supabase.js` must then set `detectSessionInUrl: false`, at least on `/auth/` (routed to frontend-engineer).
6. Session storage key: `sb-<first label of the Supabase hostname>-auth-token` in `localStorage` (supabase-js `index.mjs`: ``sb-${baseUrl.hostname.split(".")[0]}-auth-token``). Production: `sb-hifazyjrnbhkchlrzyqq-auth-token`; local mock on `localhost`: `sb-localhost-auth-token`; on `127.0.0.1`: `sb-127-auth-token`. Code verifiers live under keys starting with the same prefix and containing `code-verifier`.

## Calls the app makes (request shapes from auth-js 2.120.0, checked in example 03)
| Call | HTTP | Notes |
|---|---|---|
| `signUp({ email, password, options: { emailRedirectTo } })` | `POST /auth/v1/signup?redirect_to=…` body `{ email, password, data: {}, code_challenge, code_challenge_method: "s256" }` | No session while confirmation is on |
| `signInWithPassword({ email, password })` | `POST /auth/v1/token?grant_type=password` | Wrong password and unconfirmed email both give `invalid_credentials` in our mock **[verify live: unconfirmed may return `email_not_confirmed`]**; the UI shows one message either way |
| `signInWithOAuth({ provider: "google", options: { redirectTo } })` | builds `GET /auth/v1/authorize?provider=google&redirect_to=…&code_challenge=…&code_challenge_method=s256` and navigates there (top level) | `skipBrowserRedirect: true` returns the URL instead (tests) |
| `exchangeCodeForSession(code)` | `POST /auth/v1/token?grant_type=pkce` body `{ auth_code, code_verifier }` | Verifier removed after the call, success or not |
| `resetPasswordForEmail(email, { redirectTo })` | `POST /auth/v1/recover?redirect_to=…` with a code challenge; the stored verifier is suffixed `/recovery` | Exchange returns `redirectType: "recovery"` |
| `updateUser({ password })` | `PUT /auth/v1/user` | |
| `mfa.enroll({ factorType: "totp" })` | `POST /auth/v1/factors` | supabase-js **prefixes** `totp.qr_code` with `data:image/svg+xml;utf-8,` (note 09) |
| `mfa.challenge({ factorId })` / `mfa.verify({ factorId, challengeId, code })` | `POST /auth/v1/factors/:id/challenge` / `…/verify` | verify returns a new session and fires `MFA_CHALLENGE_VERIFIED` |
| `mfa.getAuthenticatorAssuranceLevel()` | decodes the session JWT; calls `GET /auth/v1/user` for factors | `{ currentLevel, nextLevel, currentAuthenticationMethods }` |
| `signOut()` | `POST /auth/v1/logout?scope=global` | **Default scope is `global`** (note 08) |
| `getSession()` | none (storage) | Not proof of identity on a server; our Functions never trust it |

Every request carries `apikey: <publishable key>`; authenticated calls add `Authorization: Bearer <access_token>`.

## getClaims vs getUser
- `supabase.auth.getClaims()` verifies the JWT against the JWKS (asymmetric keys) and is "meant to be used only with JWTs issued by Supabase Auth" (JWT guide). We don't run supabase-js in Functions; we use `jose` directly with the same JWKS URL (note 05, example 02).
