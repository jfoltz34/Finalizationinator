# 11 — Supabase Auth: flows, roles, checks and the owner runbook

**Answer first.** People sign in with Supabase Auth: email + password (email confirmed) or Google, always with PKCE. The browser sends the access token as `Authorization: Bearer …` to our Functions. Every Function except `GET /api/health` verifies the token (`requireUser`) and reads the caller's role fresh from `public.profiles` (`requireRole`). The Agent Console needs `super_admin` **and** a TOTP-verified session (`aal2`); Approve also needs a TOTP code entered in the last 10 minutes. Only the project URL and the **publishable** key are used anywhere. The owner applies one migration, sets the dashboard as in §7, and promotes the first `super_admin` by hand (§6).

Binding: [ADR-004, ADR-005, ADR-006, D1–D11](decisions.md). Route shapes and error codes: [13](13-app-contract.md) (single source of truth). Threats and controls: [07](07-agent-console-security.md). Sources for every Supabase fact: [`knowledge/supabase-auth-engineer/`](../knowledge/supabase-auth-engineer/README.md) (cited as K01–K10). Owner: `supabase-auth-engineer`. Reviewer: `security-expert`. Written 2026-12-12.

---

## 1. Who checks what

| Layer | Check | Where | Is it security? |
|---|---|---|---|
| Supabase Auth | password, email confirmation, Google, TOTP; issues JWTs | Supabase (managed) | yes |
| Postgres RLS | a user reads only their own `profiles` row; nobody but the owner writes it | migration §3 | yes |
| Functions | token valid (`requireUser`), role from DB (`requireRole`), `aal2`, step-up at Approve | `netlify/functions/_lib/auth.mts` §4 | **yes: the only gate for our API** |
| Browser | page guards, redirects to `/auth/` | `src/app/api.js`, `src/pages/**` | **no**: UX only |

Self-registration is harmless by design: a new account is `user`, which reaches only static pages and `/api/me` (D3, SEC-AUTH-13).

---

## 2. Browser flows (supabase-js 2.120.0, PKCE)

Client: `createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { flowType: "pkce", detectSessionInUrl: false } })` in `src/app/supabase.js`.
- `flowType` defaults to `implicit`; we need `pkce` (K04).
- `detectSessionInUrl` defaults to `true`, and then the client **already exchanges `?code=` on load**. docs/13 §1.2 has the page call `exchangeCodeForSession(code)` itself, so that call would fail as a second use. Set it `false` (at least on `/auth/`) **or** drop the explicit call and wait for `onAuthStateChange`. Pick one (K04; routed to frontend-engineer).
- Session: `localStorage` key `sb-hifazyjrnbhkchlrzyqq-auth-token` (`sb-<first label of the Supabase host>-auth-token`, K04).

PKCE rules (K04): the `?code=` is valid **5 minutes**, **once**, and only in the **same browser** that started the flow (the code verifier is in its storage). After an exchange the page calls `history.replaceState` to drop `code` (SEC-AUTH-11).

### 2.1 Redirect URLs used by the app
| Purpose | `redirectTo` / `emailRedirectTo` (built from `location.origin`, never from a parameter) |
|---|---|
| Email confirmation, Google return | `<origin>/auth/?mode=callback` |
| Password reset | `<origin>/auth/?mode=reset` |

`<origin>` is the production site or `http://localhost:8888`. Deploy Previews are not on the list, so sign-in doesn't work there (D6). How Supabase matches these is in K03: same origin as the Site URL is always allowed; other entries are globs matched against the full URL including `?mode=…`; anything else falls back to the Site URL.

### 2.2 Sign up and confirm email (`mode=signup` → `mode=callback`)
1. Browser → Supabase `POST /auth/v1/signup?redirect_to=<origin>/auth/?mode=callback` with email, password, `data: {}` (never metadata), PKCE challenge.
2. Supabase → browser: no session. UI always says "If that address can be used, we've sent an email." (Supabase also hides existing accounts, K02.)
3. Supabase → user: confirmation email (default template, `{{ .ConfirmationURL }}`). **Don't switch to a `token_hash` template**: that needs a server route we don't have (K02).
4. User clicks → `https://hifazyjrnbhkchlrzyqq.supabase.co/auth/v1/verify…` → Supabase **marks the email confirmed**, then redirects to `<origin>/auth/?mode=callback&code=…`.
5. Same browser: `exchangeCodeForSession(code)` → signed in → `next` (or `/`).
   Other browser or device (phone mail app): the exchange fails (no verifier), **but the email is already confirmed** (K02, example 03). The page must say "Email confirmed. Sign in to continue." and show the sign-in form. It must not say "link expired".
6. Supabase's trigger creates `profiles(id, role='user')` (§3).

### 2.3 Sign in with email (`mode=signin`)
1. `signInWithPassword({ email, password })` → `POST /auth/v1/token?grant_type=password`.
2. Any failure → "Email or password is incorrect, or the email isn't confirmed yet." (docs/13 §1.2). Never Supabase's text.
3. `mfa.getAuthenticatorAssuranceLevel()`: if `currentLevel` is `aal1` and `nextLevel` is `aal2`, go to `mode=mfa` (verify). Otherwise go to `next`.

### 2.4 Sign in with Google (`mode=signin` → Google → `mode=callback`)
1. "Continue with Google" → `signInWithOAuth({ provider: "google", options: { redirectTo: "<origin>/auth/?mode=callback" } })`. supabase-js stores the code verifier and does a **top-level navigation** (no popup, no iframe, no Google script; CSP stays `script-src 'self'`) to `https://hifazyjrnbhkchlrzyqq.supabase.co/auth/v1/authorize?provider=google&redirect_to=…&code_challenge=…&code_challenge_method=s256`.
2. Supabase → Google consent → Google → `https://hifazyjrnbhkchlrzyqq.supabase.co/auth/v1/callback`.
3. Supabase → `<origin>/auth/?mode=callback&code=…` → `exchangeCodeForSession(code)` → step 3 of §2.3.
4. A Google account whose email matches an existing user is **linked** to that user: one user, one role (K02).

### 2.5 Forgot and reset password (`mode=forgot` → `mode=reset`)
1. `resetPasswordForEmail(email, { redirectTo: "<origin>/auth/?mode=reset" })` → always "If that address can be used, we've sent an email." (Supabase returns no error for unknown addresses, K02.)
2. Email link → Supabase `/verify` → `<origin>/auth/?mode=reset&code=…`.
3. Same browser: `exchangeCodeForSession(code)` (result `redirectType: "recovery"`) → form "New password" → `updateUser({ password })` → `/auth/?mode=signin`.
   Other device: the exchange fails. Show "Open the link on the device where you asked for it, or ask again here."

### 2.6 MFA enrolment (`mode=mfa`, no verified factor yet)
1. Signed in at `aal1`. `mfa.enroll({ factorType: "totp" })`.
2. Show `data.totp.qr_code` in an `<img>` (supabase-js returns `data:image/svg+xml;utf-8,<svg…>`, K09; `img-src 'self' data:` covers it) **and** `data.totp.secret` as copyable text with a label (WCAG; for people who can't scan). Never log or send either to our API.
3. User types the 6-digit code (`autocomplete="one-time-code"`, `inputmode="numeric"`) → `mfa.challenge({ factorId })` → `mfa.verify({ factorId, challengeId, code })`.
4. Success: the session is `aal2`. Supabase also ends this user's **other sessions that are still `aal1`** (K09). Go to `next` (or `/agents/`).
5. Wrong code: "That code didn't work. Check the time on your phone and try again." TOTP verify is limited to 15 requests/minute per IP (K10).

### 2.7 MFA at sign-in (`mode=mfa`, factor exists)
`mfa.listFactors()` → the verified TOTP factor → `challenge` → `verify` → `aal2`.

### 2.8 Step-up at Approve (D8, docs/13 §4.9)
1. The Approve dialog asks for a TOTP code → `mfa.challenge` + `mfa.verify` in the existing `aal2` session.
2. Supabase updates the session's `totp` `amr` timestamp to now and returns a new access token for the **same** session (confirmed from the Auth server source, K09; live check §10).
3. The dialog sends `POST /api/proposals/:id/approve` with that new token. `requireStepUp` accepts it if the newest `amr` entry with `method: "totp"` is ≤ 600 s old.

### 2.9 Sign out
`supabase.auth.signOut()` uses scope **`global`** by default: all of this user's sessions end on every device (K08). Then clear `sessionStorage` chat data and go to `/`. The old access token stays valid for JWKS checks until `exp` (≤ 1 h), but `GET /auth/v1/user` refuses it at once with `session_not_found`, and Approve always calls it (§4).

---

## 3. Database: `supabase/migrations/20261212000000_profiles.sql`

Written by B2; **applied only by the owner** (§7.1). Agents never run SQL on the live project.

| Element | Content | Why (K07) |
|---|---|---|
| Table | `public.profiles(id uuid primary key references auth.users on delete cascade, role text not null default 'user' check (role in ('user','super_admin')), created_at timestamptz not null default now())` | deleting a user removes the role |
| RLS | `alter table public.profiles enable row level security` | required for every exposed table |
| Grants | **`revoke all on table public.profiles from anon, authenticated; grant select on table public.profiles to authenticated;`** | the RLS guide's order. B-7's narrower `revoke insert, update, delete` alone would leave `TRUNCATE` (not covered by RLS) to both roles and `SELECT` to `anon` on projects with default grants; example 01 shows it. B2's migration revokes all. |
| Policy | `create policy "profiles: read own row" on public.profiles for select to authenticated using ((select auth.uid()) = id)` | per-statement `auth.uid()`; `anon` excluded |
| Trigger | `private.handle_new_user()` `security definer set search_path = ''` inserts `(new.id)` only; `execute` revoked from `public, anon, authenticated`; `after insert on auth.users for each row` | never copies user metadata; not callable over the Data API (SEC-AUTH-09) |

Tested in PGlite in `knowledge/supabase-auth-engineer/examples/01-profiles-rls-pglite/` (18 tests) and by B2 in `tests/auth/`.

---

## 4. Function checks (`netlify/functions/_lib/auth.mts`)

Exact interface: docs/13 §5. In plain words:

| Helper | What it proves | Fails with |
|---|---|---|
| `requireUser(req, { forceGetUser? })` | The Bearer token was issued by **our** Supabase project for a signed-in user, and hasn't expired. Returns `{ userId, email?, aal, amr, token }`. | 401 `unauthorized`; 503 `auth_unavailable` if Supabase can't be reached |
| `requireRole(user, roles, { aal?, strictAal? })` | `profiles.role` read **now** through PostgREST with the user's own token (RLS returns only their row) is in `roles`; then the AAL. | 403 `forbidden_role`, 403 `mfa_required`; 503 on read error (fail closed) |
| `requireConsole(req)` | `requireUser` + `requireRole(["super_admin"], { aal: "aal2" })`; break-glass audited | as above |
| `requireStepUp(user)` | Newest `totp` `amr` entry ≤ 600 s old | 403 `step_up_required` |

Every 401 carries a server-side `reason` on the thrown `HttpError` (never in the response body, which stays `{ error: "unauthorized", requestId }`): `expired` = a genuine token whose only fault is `exp` (jose checks the signature before the claims), `missing` = no `Authorization` header, `invalid` = everything else (bad signature, shape, alg, unknown `kid`, wrong claims, a getUser refusal). Decision D25: the per-IP `authfail` limit counts `invalid` (and the caller decides on `missing`), not `expired`, so a stale tab in a shared office can't lock everyone out, while forgery still can't escape the limit: a token only reaches `expired` after its signature verified. In `getuser` mode Supabase's 401 can't be told apart, so it counts as `invalid`.

How the token is verified (`SUPABASE_JWT_VERIFY`, D1):
- **`auto`** (default): an ES256/RS256 token is checked locally against `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` (cached ≤ 10 min); getUser is used only if the JWKS holds no ES256/RS256 key.
- **HS256 is refused before any network call, in every mode (D16).** We never verify HS256; we don't hold the secret (ADR-006). So rotating the project to an **ES256 signing key is a hard go-live requirement** (§7.2, §10 V8).
- **`jwks`**: local only, ES256/RS256 only. **`getuser`**: always ask Supabase.
- Local checks: `iss = ${SUPABASE_URL}/auth/v1`, `aud = authenticated`, `exp` (30 s skew), `sub` is a UUID, `role` claim `authenticated`. `aal` is always present in Supabase tokens (K05); absent is still treated as `aal1`.
- **Why Approve also calls getUser:** a JWKS check can't see sign-out, deletion or a ban until `exp`. `GET /auth/v1/user` checks that the token's **session still exists** and the user exists and isn't banned. It answers **403** (`session_not_found`, `user_not_found`, `user_banned`), so treat any non-200 as invalid (K08).
- Role: never from JWT claims, `user_metadata` or `app_metadata` (users can edit `user_metadata`, K07). Demotion takes effect on the next request; no role cache.

Example code for these rules: `knowledge/supabase-auth-engineer/examples/02-jwks-verify/` (27 tests).

| Situation | Normal console route | Approve |
|---|---|---|
| Valid `super_admin`, `aal2`, fresh TOTP | 200 | 200 (then the rest of the Approve gates) |
| Signed out on another tab | 200 until `exp` (≤ 1 h) | **401** (getUser) |
| Demoted to `user` | **403** next request | **403** |
| `aal1` | 403 `mfa_required` (unless `REQUIRE_AAL2=false`, audited) | **403** always |
| TOTP older than 10 min | 200 | 403 `step_up_required` |

---

## 5. Environment variables (Netlify → Site configuration → Environment variables)

Names only; values never go in the repo, docs, chat or logs. Full table: docs/13 §8.

| Name | Scope | Value |
|---|---|---|
| `VITE_SUPABASE_URL` | Builds | `https://hifazyjrnbhkchlrzyqq.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Builds | the project's publishable key (`sb_publishable_…`) from Supabase **Settings → API Keys** |
| `SUPABASE_URL` | Functions | same URL |
| `SUPABASE_PUBLISHABLE_KEY` | Functions | same publishable key |
| `SUPABASE_JWT_VERIFY` | Functions | unset (= `auto`) |
| `REQUIRE_AAL2` | Functions | unset (= `true`); `false` only for break-glass (§9) |
| `SITE_URL` | Functions | **required in production**: the production origin, e.g. `https://<site>.netlify.app` (or the custom domain if it is primary). The POST `Origin` check (Approve, chat, jobs, reject) and the allowed origin come from it; missing or unparsable in production → every POST answers `503 config_error` (docs/13 §2.5, D21). Must be the same origin as the Supabase Site URL and redirect URLs (§2.1, §7.2). |
| `FUNCTION_TIME_LIMIT_MS` | Functions | optional; leave **unset** (default `26000`) until the real Free-plan synchronous limit is read after the first deploy **[verify]**, then set it in ms (D20, docs/13 §8). Not an auth setting; listed so §7.4 is complete. |

**Never create:** `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` (their presence makes gated routes 503 and fails the build, SEC-ENV). **Delete if present:** `APP_PASSWORD_HASH`, `SESSION_SECRET` (retired, ADR-004). The Google client secret and the SMTP password live **only** in the Supabase dashboard, never in Netlify.

---

## 6. `super_admin` assignment runbook and log (owner only)

Only the project owner does this, in the Supabase SQL editor. The app has no "promote" endpoint (ADR-005).

**Promote**
1. The person signs up (or uses Google) at `/auth/`, confirms their email and signs in.
2. They enrol TOTP at `/auth/?mode=mfa` (§8). The page is open to any signed-in user.
3. Owner: Supabase Dashboard → **Authentication → Users** → open the person → copy the **User UID**.
4. Owner checks the factor is verified (SQL editor):
   `select factor_type, status from auth.mfa_factors where user_id = '<uuid>';` → expect a `totp` row with `status = 'verified'`.
5. Owner promotes:
   `update public.profiles set role = 'super_admin' where id = '<uuid>' returning id, role;` → expect exactly **1 row**.
   0 rows means a **wrong uuid** (copy it again from Authentication → Users) or a **failed trigger** (check `select 1 from public.profiles where id = '<uuid>';` and that `on_auth_user_created` exists on `auth.users`). The migration already gave every existing user a row, so "signed up before the migration" is not a cause.
6. Owner adds a row to the log below and commits it in a reviewed session (docs/11 isn't changed through Console Approve).
7. Takes effect on the person's next request: `/api/me` returns `role: "super_admin"` and, once they are at `aal2`, `mfaRequired: false`.

**Demote or remove:** `update public.profiles set role = 'user' where id = '<uuid>' returning id, role;` and log it. Immediate. To lock someone out completely, also **ban or delete** the user in Authentication → Users: Approve refuses at once (getUser), other routes within ≤ 1 h.

**Assignment log** (uuid only: no email, no name of the person promoted; "By" is the owner's initials or role)

| Date (UTC) | User id (uuid) | Change | By | Reason | TOTP verified |
|---|---|---|---|---|---|
| _yyyy-mm-dd_ | _00000000-0000-0000-0000-000000000000_ | promote / demote | _owner initials_ | _e.g. first super_admin (D7)_ | yes / no |

---

## 7. Owner checklist: migration, dashboard, Google, Netlify

Do these in order. Agents document; **the owner performs them** (D10). Until done, sign-in fails cleanly and the console returns 403/503.

### 7.1 Apply the migration
1. Supabase Dashboard → **SQL Editor** → New query.
2. Paste the whole of `supabase/migrations/20261212000000_profiles.sql` → **Run**. It must finish with no error.
3. Read-only checks:
   - `select relrowsecurity from pg_class where oid = 'public.profiles'::regclass;` → `true`
   - `select policyname, cmd, roles from pg_policies where schemaname = 'public' and tablename = 'profiles';` → one row, `SELECT`, `{authenticated}`
   - `select grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name = 'profiles' and grantee in ('anon','authenticated');` → only `authenticated | SELECT`
4. Sign up a throwaway account and check `select role from public.profiles where id = '<its uuid>';` → `user`. Delete the throwaway in Authentication → Users; its profile row goes too (cascade).
5. No separate backfill is needed: the migration itself gives every user who signed up before it a `user` row (an idempotent `insert … select id from auth.users … on conflict do nothing`, id only). Check: `select count(*) from auth.users u left join public.profiles p on p.id = u.id where p.id is null;` → `0`.

### 7.2 Supabase dashboard
| Where (Supabase Dashboard) | Setting | Value | Source |
|---|---|---|---|
| Authentication → **URL Configuration** | Site URL | `https://<production site>` (Netlify `URL`: custom domain or `*.netlify.app`) | K03 |
| same | Redirect URLs (exact, no wildcards, D6) | `https://<production site>/auth/?mode=callback`, `https://<production site>/auth/?mode=reset`, `http://localhost:8888/auth/?mode=callback`, `http://localhost:8888/auth/?mode=reset` | K03 |
| Authentication → **Sign In / Providers** | Allow new users to sign up | on (D3) | K02 |
| same → Email | Enable email provider; **Confirm email** | on; on (PKCE can't be used with autoconfirm) | K02 |
| same | Allow anonymous sign-ins | **off** | K02, SEC-AUTH-12 |
| same | Allow manual linking | off | K02 |
| same → **Google** | Enabled; Client ID; Client Secret | from §7.3; secret only here | K06 |
| Authentication → **Multi-Factor** | TOTP (App Authenticator) | enrolment and verification **enabled** (on by default; check it isn't "Verification Disabled") | K09 |
| Authentication → **Emails → SMTP Settings** | Custom SMTP | on, with your provider (e.g. Resend, Postmark, AWS SES), sender domain with SPF/DKIM/DMARC. **Required before real users**: built-in email sends only to org team members, 2 per hour (D2) | K10 |
| Authentication → **Rate Limits** | Email sent per hour | what your SMTP plan allows (30/h default with custom SMTP) | K10 |
| Authentication → **Attack Protection** | CAPTCHA | off (D5: needs a third-party script, CSP forbids) | K10 |
| same / Providers → Email | Minimum password length | **12** (SEC-AUTH-12) | K02 |
| same | Leaked password protection | on **if** on Pro or above; not available on Free (D2) | K02 |
| Authentication → **Sessions** | Access token (JWT) expiry | **3600 s** (default; ≤ 1 h) | K08 |
| Settings → **JWT Keys** (JWT signing keys) | Migrate JWT secret → **Rotate keys** to the new ES256 key → after ≥ 1 h 15 min, **revoke** the legacy secret | **Hard go-live requirement (D16):** HS256 tokens are refused, so while the project still signs with the legacy secret every API call returns 401 (§10 V8). Also lets `auto` verify locally (D1, ADR-006) | K05 |
| Settings → **API Keys** | Publishable key | copy into Netlify (§5). Don't create or use a secret key | K01 |
| same | Legacy `anon` / `service_role` keys | **disable** once nothing uses them (the app never does) | K01 |
| Authentication → **Email Templates** | Confirm signup, Reset password | **leave the defaults** (`{{ .ConfirmationURL }}`); no user data in templates | K02, K10 |

### 7.3 Google Cloud (Google Auth Platform console)
1. Create or choose a project → **Audience** (External; add test users while in Testing).
2. **Data Access (Scopes)**: add `openid`; keep `userinfo.email`, `userinfo.profile`. Nothing else.
3. **Branding** (optional): app name and logo.
4. **Clients → Create client → Web application**:
   - Authorized JavaScript origins: `https://<production site>` (and `http://localhost:8888` only while developing; remove later).
   - Authorized redirect URIs: **`https://hifazyjrnbhkchlrzyqq.supabase.co/auth/v1/callback`**
5. Copy Client ID and Client Secret into Supabase (§7.2, Google). Don't paste the secret anywhere else.

### 7.4 Netlify
1. Set the env vars in §5 (Builds scope for `VITE_*`, Functions scope for the rest), production context, including `SITE_URL` (required; without it every POST is `503 config_error`). Leave `FUNCTION_TIME_LIMIT_MS` unset until the Free-plan limit is known. The complete list of every variable the app reads, auth and non-auth, is the env table in [README.md → Deploy](../README.md#deploy-netlify-free-plan-adr-002); the contract is docs/13 §8.
2. Delete `APP_PASSWORD_HASH` and `SESSION_SECRET` if they exist.
3. Redeploy. Check the deployed CSP has `connect-src 'self' https://hifazyjrnbhkchlrzyqq.supabase.co` (generated from `VITE_SUPABASE_URL`, L-8).

4. Turn **Deploy Previews and branch deploys off** (Site configuration → Build & deploy → Branches and deploy contexts), as recorded in [04 §9.1](04-netlify-architecture.md#91-settings-to-record-in-the-netlify-ui-owner-first-deploy). Preview URLs aren't on the Supabase redirect list (D6), and previews must not get the production env vars.
5. Set `GITHUB_TOKEN` in the **production context only** (Functions scope): a fine-grained token, Contents read/write on this repository only, **expiry 90 days or less**; put a rotation reminder in the calendar ([ADR-003](decisions.md)).

### 7.5 First super_admin (D7)
Follow §8, then §6. Log it.

---

## 8. MFA enrolment for the first admin (the lead)

1. On the production site, **Sign in** (email or Google). Confirm the email first if asked.
2. Open `/auth/?mode=mfa`. Install an authenticator app if needed (any TOTP app: Google Authenticator, Microsoft Authenticator, 1Password, Authy…).
3. Scan the QR code, or type the secret shown under it.
4. Enter the 6-digit code → **Verify**. You are now at `aal2`; any other signed-in sessions of yours that hadn't done MFA are signed out.
5. Tell the owner you're done. The owner checks the factor and promotes you (§6 steps 3–6).
6. Open `/agents/`. Each new sign-in asks for a code. Each **Approve** asks for a fresh code (step-up, valid 10 minutes).
7. Keep a second way back in: enrol a second TOTP device now if you can **[verify: the `/auth/` page may support only one factor; Supabase allows several]**, and store the secret in a password manager.

---

## 9. Lost authenticator and break-glass

1. **Preferred:** owner deletes the person's factor: Dashboard → Authentication → Users → user → MFA factors → delete **[verify exact menu]**. The person signs in (aal1) and enrols again (§8). The role is unchanged.
2. **Only if no owner access to the dashboard**: set Netlify `REQUIRE_AAL2=false` → redeploy. `super_admin` at `aal1` can chat and inspect, every request writes an `aal2_break_glass` audit event, and **Approve still requires aal2 and step-up**. Fix the factor, delete the variable, redeploy. Log both deploys (SEC-AUTH-08).

---

## 10. Open items to check on the live project (no secrets needed)

| # | Check | How | Why |
|---|---|---|---|
| V1 | Re-verify refreshes the `totp` `amr` timestamp (step-up) | Sign in, verify TOTP, copy `amr` from the decoded access token (in the browser devtools, never paste the token anywhere); wait 2 min; verify again; compare | Confirmed from Auth source and in the mock, not on the hosted release (K09) |
| V2 | `GET /auth/v1/user` returns 403 `session_not_found` after sign-out | QA test against the live project with a test account | Official error reference says so (K08); confirms the hosted behaviour |
| V3 | Is `GET /auth/v1/user` rate-limited per IP? | Watch for 429s from Functions at Approve; Auth logs | Docs table says yes, source says only `PUT` (K10). Shared Netlify IPs |
| V4 | Redirect with `?mode=` + appended `&code=` accepted for `localhost:8888` | Local sign-in with Google against the real project | Glob reading of the source (K03) |
| V5 | Unconfirmed-email sign-in error code (`email_not_confirmed` vs `invalid_credentials`) | Try it | UI text is the same either way (K04) |
| V6 | New project still has default `anon`/`authenticated` grants on `public` | §7.1 step 3 output | Decides whether the B-7 revoke would have left TRUNCATE (K07) |
| V8 | Does the project already sign with an asymmetric key? | Decode any access token's header in devtools: `alg` should be `ES256` | If `HS256`, rotate keys (§7.2) before go-live: HS256 is refused (D16) and every API call would return 401 |
| V7 | Free-plan limits: pausing after inactivity, which Auth settings are paid (session time-box, leaked-password protection) | supabase.com/pricing | D2 |

---

## 11. Doc URLs (routed from A2)

Checked 2026-12-12 against the Supabase docs search index (`mcp__Supabase__search_docs`) and the docs' GitHub source. supabase.com itself was not reachable from the build environment.

| URL in docs/README.md | Status |
|---|---|
| https://supabase.com/docs/guides/auth | OK |
| https://supabase.com/docs/guides/auth/jwts | OK |
| https://supabase.com/docs/guides/auth/signing-keys | OK |
| https://supabase.com/docs/guides/api/api-keys | Changed: canonical is **https://supabase.com/docs/guides/getting-started/api-keys**; redirect **[verify]** |
| https://supabase.com/docs/guides/database/postgres/row-level-security | OK |
| https://supabase.com/docs/guides/auth/auth-mfa | OK |
| https://supabase.com/docs/guides/auth/redirect-urls | OK |
| https://supabase.com/docs/guides/auth/social-login/auth-google | Changed: moved to **https://supabase.com/docs/guides/auth/social-sign-in/auth-google**; old path redirects permanently (docs redirect rule) |
| https://supabase.com/docs/reference/javascript/auth-api | Changed: not found in the index **[verify]**; per-method pages exist, e.g. https://supabase.com/docs/reference/javascript/auth-signup, …/auth-signinwithpassword, …/auth-mfa-enroll, …/auth-getuser |

Also used: https://supabase.com/docs/guides/auth/jwt-fields, …/auth/passwords, …/auth/password-security, …/auth/sessions, …/auth/sessions/pkce-flow, …/auth/signout, …/auth/auth-mfa/totp, …/auth/managing-user-data, …/auth/rate-limits, …/auth/auth-smtp, …/auth/auth-captcha, …/auth/auth-identity-linking, …/auth/general-configuration; Auth server source https://github.com/supabase/auth.
