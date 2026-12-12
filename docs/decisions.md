# Decisions (ADR log)

Decisions made by the project lead. Agents build against these; changing one needs a new entry here and the lead's approval.

## ADR-001: Approve commits straight to `main` (2026-12-11)
**Decision:** When the user clicks **Approve** in the Agent Console, the Netlify Function makes **one atomic, fast-forward commit directly to `main`** (Git Database API, [09 Option B](09-github-commits.md)). The push triggers the Netlify production deploy. There is no branch, pull request or second approval.

**Consequences**
- `main` must accept direct pushes from the token owner: no "require a pull request" branch rule on `main`. Keep "block force pushes" and "block deletion" on.
- No Deploy Preview stands between Approve and production, so the safety net is: server-side allow-list re-check at approve time, the content-hash binding, the red-flag scan with a second confirmation ([07](07-agent-console-security.md)), CI on `main` after the fact, and **fast rollback** (Netlify "Publish deploy" on the previous deploy, then `git revert`).
- The PR flow ([06](06-agent-console.md), [09 Option C](09-github-commits.md)) is **not built**. The token does **not** get the Pull requests permission.

## ADR-002: Stay on the Netlify Free plan (2026-12-11)
**Decision:** Build for the **Free** plan. Anything that needs a paid plan must have a Free-plan path, or be left out.

**Consequences** (plan features change often: `netlify-engineer` confirms each **[verify]** item on Netlify's pricing and docs pages before relying on it)
- **Long agent jobs:** design for the case where **background functions are not available on Free** **[verify]**. The default runner is the **step loop**: the browser calls `POST /api/jobs/:id/step` repeatedly; each call runs one bounded agent step (one Claude call + its tool calls) inside the synchronous time limit and saves state to Blobs ([08](08-long-running-agent-jobs.md)). If background functions turn out to be available on Free, they can be switched on later behind the same job API.
- ~~**Password gate:** Netlify's site-wide password protection is a paid feature, so **the app's own gate is the only gate** ([07 §1](07-agent-console-security.md)).~~ **Superseded by ADR-004 below (2026-12-12):** the shared password gate is retired. Sign-in is Supabase Auth; the Functions' own per-request checks are still the only gate (Netlify's paid password protection stays unused).
- **Rate limiting:** don't depend on Netlify's declarative rate-limit rules **[verify Free availability]**; the Blobs counters are the primary limiter.
- **Environment variables:** per-deploy-context values and the "contains secret values" flag may be paid-only **[verify]**. Keep secrets in Functions scope, keep secret scanning on, and **don't give Deploy Previews a GitHub token at all** (if per-context values aren't available, the approve function refuses to run unless `CONTEXT === "production"`).
- **Usage caps:** Free has monthly limits (function invocations/compute, bandwidth, build minutes) and the site can be paused when they are exceeded. Cache API responses in Blobs, poll jobs with backoff, and keep agent steps short.
- Netlify Blobs, Functions (synchronous and streaming), scheduled functions and Deploy Previews are assumed available on Free **[verify]**.

## ADR-003: GitHub access through a fine-grained personal access token (2026-12-11)
**Decision:** The Approve function authenticates to GitHub with a **fine-grained personal access token**, not a GitHub App.

**Token settings:** resource owner = repo owner; **Only select repositories → `Finalizationinator`**; Repository permissions **Contents: Read and write** only (Metadata read is automatic); **expiration ≤ 90 days**; stored as Netlify env var `GITHUB_TOKEN` (Functions scope), production only.

**Consequences**
- Commits are authenticated as the token owner. Agent identity goes in the commit message trailers (`Agent:`, `Proposal:`).
- Someone must rotate the token before it expires. The app shows a clear "GitHub token expired" message on 401, and `qa-engineer`'s release checklist includes the expiry date.
- A GitHub App remains the upgrade path if the token's tie to a person or its manual rotation becomes a problem.

## ADR-004: Sign in with Supabase Auth, replacing the shared password gate (2026-12-12)
**Status:** Accepted (lead's request for named users and Google sign-in; build plan 2026-12-12). Supersedes the "Password gate" bullet of ADR-002 and docs/07 §1 as first written.

**Context:** The first design gated the console with one shared password (`APP_PASSWORD_HASH`, a signed `SESSION_SECRET` cookie, `/api/auth/login|logout`). It has no named users, no audit of *who* approved, no MFA and no way to remove one person's access. The lead wants named accounts with email and Google sign-in. We still want no server that we run or patch: today the managed services are Netlify, GitHub and Anthropic.

| Option | For | Against |
|---|---|---|
| A. Keep the shared password gate | Already designed; no new vendor | No identities, no MFA, one leaked password opens the console; can't revoke one person |
| B. Netlify Identity | Same vendor | Deprecated ([07 §1](07-agent-console-security.md)); don't build on it |
| C. **Supabase Auth** (managed Auth + Postgres used only for `profiles`) | Email + password, email confirmation, reset, Google OAuth with PKCE, TOTP MFA, JWKS-verifiable JWTs; Free tier; no server of ours | A new external dependency; tokens live in the browser (localStorage); owner must configure a dashboard |
| D. Another hosted IdP (Auth0, Clerk, …) | Similar features | Third-party script or SDK in the page; pricing; nothing the team already knows |
| E. Our own auth server | Full control | Breaks "no servers we run"; we'd own password storage |

**Decision:** Option C.
- Managed services are Netlify, **Supabase**, GitHub and Anthropic. We run no servers; the Functions stay stateless and Supabase holds only `auth.*` and `public.profiles`.
- Browser: `createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { flowType: "pkce" } })`. Flows: `signUp` (email confirmation, `emailRedirectTo` = `<origin>/auth/?mode=callback`), `signInWithPassword`, `signOut`, `resetPasswordForEmail` (redirect `<origin>/auth/?mode=reset`) → `updateUser({ password })`, `signInWithOAuth({ provider: "google", options: { redirectTo: "<origin>/auth/?mode=callback" } })` → `exchangeCodeForSession`. Error messages are generic (no account enumeration).
- Browser → Functions: `Authorization: Bearer <access_token>` on every `/api/*` call except `GET /api/health`. **No auth cookies.** POSTs also need `Content-Type: application/json` and `Origin` equal to the site origin.
- Retired: `APP_PASSWORD_HASH`, `SESSION_SECRET`, the session cookie, `/api/auth/login`, `/api/auth/logout`, `requireSession()`. They are not built.
- Endpoint shapes and the auth helper interface: [13-app-contract.md](13-app-contract.md). Flows and owner setup: `docs/11-supabase-auth.md`.

**Consequences**
- Easier: named users; the audit log and the commit trailer record a user id (`Approved-by: supabase-user <uuid>`); MFA becomes possible (ADR-005); one person can be removed in the Supabase dashboard; CSRF risk drops because the token is not sent automatically (the Origin check stays as defence in depth).
- Harder: access tokens sit in `localStorage`, so an XSS bug would leak them. Mitigations are mandatory: strict CSP (`script-src 'self'`, no third-party scripts), no `innerHTML` with untrusted data, and `connect-src 'self' <Supabase origin>` only ([07](07-agent-console-security.md)).
- CSP and the service worker change: `connect-src` adds exactly the Supabase project origin (generated at build from `VITE_SUPABASE_URL`, L-8); Google sign-in is a top-level navigation; the service worker never caches or intercepts `/api/**`, Supabase requests, or any request with an `Authorization` header.
- If Supabase is down, sign-in and the console are down; the static public pages still load.
- The owner must configure the Supabase dashboard (Site URL, exact redirect URLs, Google provider, email confirmation, custom SMTP, asymmetric JWT signing keys, MFA TOTP) and apply the migration. The team documents this and does not perform it (D14).
- Deploy Previews cannot sign in, because their URLs are not in the redirect allow-list (D6).
- `CLAUDE.md` ("No other servers") and the skills that describe the password gate (`auth-sessions` and others) must be updated to say "no servers we run; managed: Netlify, Supabase, GitHub, Anthropic".
- Supabase Free-plan limits (project pausing after inactivity, low built-in email rate, which features are paid) are **[verify]** on supabase.com/pricing before launch (D2).
- Review this ADR one month after the first real sign-in.

## ADR-005: Roles in profiles with RLS; super_admin-only console with MFA, checked per request (2026-12-12)
**Status:** Accepted (build plan 2026-12-12; D4 decided: MFA enforced from day one).

**Context:** Signing in (ADR-004) must not be enough to spend Claude credit or change production. Only a few named people may use the Agent Console, and an Approve commits straight to `main` (ADR-001). Where the role lives decides how fast a demotion takes effect and who can grant it.

| Option for the role | For | Against |
|---|---|---|
| A. Custom claim via an Access Token Hook | No extra read per request | Stale until the token expires (up to 1 h); hook config to maintain; a claim is only as safe as the hook |
| B. `app_metadata.role` | Built in | Setting it needs the admin API (secret key), which ADR-006 forbids; also stale in the token |
| C. `user_metadata.role` | — | **The user can write it.** Never use it for authorization |
| D. **`public.profiles.role`, read live** through PostgREST with the user's own JWT | Demotion is immediate; RLS limits the read to the caller's own row; no secret key | One extra round trip per request |

**Decision:** Option D, plus per-request checks and MFA.
- Roles are `user` (default) and `super_admin`. Migration `supabase/migrations/20261212000000_profiles.sql` (written, **not applied** by the team): `public.profiles(id uuid primary key references auth.users on delete cascade, role text not null default 'user' check (role in ('user','super_admin')), created_at timestamptz not null default now())`; RLS on; one `SELECT` policy to `authenticated` using `(select auth.uid()) = id`; `revoke all on public.profiles from public, anon, authenticated`, then `grant select on public.profiles to authenticated` (revoke **all**, not just insert/update/delete: RLS does not apply to `TRUNCATE`, so only the missing privilege stops it; R1/B1); an `after insert on auth.users` trigger calls a `security definer set search_path = ''` function that inserts `(new.id)` only and ignores all metadata.
- `super_admin` is granted **only** by the owner in the Supabase SQL editor (`update public.profiles set role = 'super_admin' where id = '<uuid>'`) and written in the assignment log in `docs/11-supabase-auth.md` (uuid, date, by whom; no email). The app has no "promote" endpoint.
- **Every** Function except `GET /api/health` calls `requireUser(req)` and then `requireRole(...)` on every request ([13 §5](13-app-contract.md)). The role is never taken from JWT claims or metadata. `401` = missing or bad token; `403` = wrong role or AAL.
- Console endpoints (`/api/agents*`, `/api/jobs*`, `/api/proposals*`, `/api/audit`) need `super_admin` **and** `aal2` (TOTP verified in this session). `/api/me` needs any signed-in user.
- Break-glass: env `REQUIRE_AAL2` defaults to `true`. Only the owner may set it to `false` (for example, while re-enrolling a lost authenticator). While it is `false`, a `super_admin` at `aal1` can use the console, and every such request writes an `aal2_break_glass` audit event (name per the amendment below). **Approve ignores the break-glass and always requires `aal2`.**
- Approve re-checks at click time: token (JWKS or getUser, **plus** a getUser call in every mode), a fresh role read, `aal2`, then the context gate, `contentHash`, the allow-list and the base commit ([06 §5](06-agent-console.md), [13 §4.9](13-app-contract.md)).
- Blobs records store the actor as `{ userId, role }` (the JWT `sub`). The commit trailer is `Approved-by: supabase-user <uuid>`. Rate limits are per user id, and per IP only for unauthenticated failures.
- Page guards in the UI (`/agents/` showing "This page is for super_admin", the MFA redirect) are UX only.

**Consequences**
- Easier: demoting or deleting a user takes effect on their next request; a stolen password alone can't use the console (TOTP needed); every approval names a person.
- Harder: one PostgREST read (plus JWKS or getUser) per request adds latency, which counts against the step time budget (ADR-002). JWKS is cached in memory (≤ 10 min, the Supabase edge cache time); the role is never cached.
- The first `super_admin` cannot use the console until they enrol TOTP and the owner then promotes them (D7: enrol first, promote second). Losing the authenticator needs the owner (unenrol the factor in the dashboard, or the audited break-glass).
- If the migration is not applied, the profile read fails and every console request returns 403 (fail closed); `/api/me` reports role `user`.
- Fitness functions: auth tests prove that a demoted admin gets 403, an `aal1` admin gets 403 on console routes and on Approve even with `REQUIRE_AAL2=false`, `user_metadata.role = "super_admin"` is ignored, and every function file (except health) calls `requireUser` before any other work (grep test).
- Review one month after the first super_admin is promoted.

**Amendment (2026-12-12, after the security spec [07](07-agent-console-security.md) and the lead's decision D8):**
- **Step-up at Approve:** besides `aal2`, Approve requires the token's `amr` to hold a `totp` entry no older than 10 minutes (SEC-APPR-04). In practice the admin enters a fresh authenticator code in the Approve dialog. It applies to **every** Approve, not only executable or red-flag ones, so there is one rule and one UI path. Failure → `403 step_up_required`. Whether verifying again inside an `aal2` session refreshes that timestamp is **[verify]** (supabase-auth-engineer); if it doesn't, the lead is told before release.
- **A missing profile row is a 403 everywhere,** including `/api/me` (SEC-AUTH-06: exactly one row or deny). This replaces "`/api/me` reports role `user`" above.
- **Audit event names** follow SEC-AUD-02: the break-glass event is `aal2_break_glass` (not `console.break_glass`).
- **A profiles read that is not a `200` fails closed** with `503 auth_unavailable` (R1). A `200` with zero rows or more than one row is `403 forbidden_role`.
- **Numbering:** security-expert's SEC-D1..D4 in [07 §11](07-agent-console-security.md) are this log's D8..D11 (SEC-D1 = D8 step-up, SEC-D2 = D9 content-only Approve declined, SEC-D3 = D10 sign-up on, SEC-D4 = D11 leaked-password protection off).
- Endpoint shapes for all of this are in [13](13-app-contract.md) version 2.

## ADR-006: Supabase publishable key only; no secret key, service_role key or JWT secret anywhere (2026-12-12)
**Status:** Accepted (build plan 2026-12-12; D1 decided: verification mode `auto`).

**Context:** Supabase issues a public *publishable* key (safe in a browser; all access is limited by RLS) and *secret* / legacy `service_role` keys and a JWT secret that bypass RLS or can mint tokens. A leaked secret key would give full control of the auth database; the Functions don't need that power if they act as the user.

**Decision:**
- The only Supabase values the app uses are the project URL and the **publishable** key, as env var NAMES: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (browser, build scope) and `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (Functions scope). The project URL (`https://hifazyjrnbhkchlrzyqq.supabase.co`) is not secret.
- The secret key, the `service_role` key and the JWT secret are **never** used, stored, configured or accepted as an option in code. The publishable key's *value* is not committed to the repo (it is set in Netlify env vars), even though it is public by design.
- Functions call Supabase as the user: `apikey: <publishable key>` plus `Authorization: Bearer <user access token>`, so RLS applies.
- Token verification, env `SUPABASE_JWT_VERIFY` = `auto` (default) | `jwks` | `getuser`:
  - `jwks`: verify locally against `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`; algorithms ES256 and RS256 only; `iss` = `${SUPABASE_URL}/auth/v1`; `aud` = `authenticated`; `exp` checked.
  - `getuser`: `GET ${SUPABASE_URL}/auth/v1/user` with the publishable key and the token; 200 means valid.
  - `auto`: `jwks` when the JWKS returns at least one ES256/RS256 key and the token's header `alg` is one of them; otherwise `getuser`. (The JWKS endpoint returns no keys when the project still uses a shared-secret HS256 key.)
  - Approve always calls getUser as well, whatever the mode.
- Recommendation to the owner: turn on asymmetric JWT signing keys in the dashboard, so `auto` verifies locally.

Source: Supabase "JSON Web Token (JWT)" guide, https://supabase.com/docs/guides/auth/jwts (JWKS path, "does not return any keys if you are not using asymmetric JWT signing keys", 10-minute edge cache, `GET /auth/v1/user` with `apikey` + Bearer for HS256 projects), read 2026-12-12 through the Supabase docs search.

**Consequences**
- Easier: nothing in Netlify can bypass RLS; a leak of every env var still can't read other users' profiles or mint tokens.
- Harder: the app cannot administer users (no listing, deleting or promoting from the app). That is intended: promotion is the owner's SQL-editor step (ADR-005).
- With an HS256 project, every request costs a getUser round trip to the Supabase region (slower steps); turning on asymmetric keys fixes it.
- Netlify secret scanning may flag the publishable key inlined into the browser bundle on purpose; how to mark it as expected is **[verify]** (`netlify-engineer`, docs/04).
- Fitness functions: a repo and `dist/` scan for `sb_secret_`, `service_role` and JWT-shaped strings fails the build; a code grep finds no `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_JWT_SECRET`.
- Needing a secret key later (for example, an admin screen) requires a new ADR and a security review.

## Lead decisions: defaults until the lead decides (2026-12-12)
These are the build's working decisions. Rows marked **Decided** were settled by the lead (relayed by the orchestrator). The rest are **Default until the lead decides**; changing one needs only the change named, unless it says "new ADR".

Numbering: D1–D7 come from the orchestrator's plan §5. D16–D23 are the orchestrator's wave-2 decisions (from the B1, B2, B3 and C1 hand-offs). D24–D27 come from the wave-4 reviews (D2–D8), ruled by the orchestrator and security-expert. D8–D11 are the open decisions in docs/07 §11, now decided. The plan's own D8–D11 (page HTML, `GITHUB_REPO`, setup, spend) are renumbered **D12–D15** here so the IDs don't collide. [12](12-build-plan.md) §6 has the mapping.

| # | Topic | Decision or default | To change |
|---|---|---|---|
| D1 | JWT verification | **Decided:** `SUPABASE_JWT_VERIFY=auto`; Approve always calls getUser too. The owner turns on asymmetric signing keys (ADR-006) | env var |
| D2 | Supabase plan | Default until the lead decides: Free **[verify: pausing after inactivity, built-in email rate, which protections are paid]**. Set up custom SMTP before real users | dashboard |
| D3 | Who may register | **Decided (see D10):** open self-signup with email confirmation; role `user` sees only the public pages and nothing of the console | turn off sign-ups in the dashboard (no code change) |
| D4 | MFA | **Decided:** enforced from day one; `REQUIRE_AAL2=true`; `false` only as an audited break-glass that never unlocks Approve (ADR-005) | new ADR |
| D5 | CAPTCHA | Default until the lead decides: off at launch (Supabase rate limits + email confirmation) | Turnstile needs a CSP change and a security review |
| D6 | Deploy Previews | Default until the lead decides: not in the Supabase redirect allow-list; sign-in works on production and localhost only; Approve refuses outside production | dashboard + security review |
| D7 | First super_admin | **Decided (order, see D18):** the lead's account. The lead signs in and **enrols and verifies TOTP first**; only then does the owner promote the account in the SQL editor (SEC-AUTH-10); logged in the docs/11 assignment log (uuid only) | — |
| D8 | Step-up TOTP at Approve (docs/07 SEC-APPR-04) | **Decided: adopted.** `amr` `totp` ≤ 10 min old, required on **every** Approve (ADR-005 amendment); `403 step_up_required` | new ADR |
| D9 | Content-only Approve (drop `src/**`, `public/**` from ALLOW) | **Decided: no.** Keep the baseline ALLOW list (`data/rules/**`, `src/**`, `public/**`, `docs/**`, `tests/**`) with docs/07's DENY list, which since the D2 review (finding D2-1) also covers `src/app/**` (shared runtime: auth, API client, page guards) and `src/pages/home/**`; executable changes are covered by the executable badge, red flags and the D8 step-up | security review |
| D10 | Sign-up | **Decided: on** (matches D3). A self-registered `user` reaches only static pages and `/api/me` (SEC-AUTH-13) | dashboard |
| D11 | Leaked-password protection | **Decided: off** (Supabase Pro and above only [verify on supabase.com/pricing]). Documented; minimum password length ≥ 12; MFA is mandatory for every console user | upgrade plan + dashboard |
| D12 | Page HTML on the Console allow-list (plan §5 "D8") | Default until the lead decides: root page entry points (`index.html`, `agents/`, `auth/`, `guide/`, `how-it-works/`, `resources/`) stay **off** the allow-list ([07 §4.1](07-agent-console-security.md)) | security review |
| D13 | `GITHUB_REPO` (plan §5 "D9") | Default until the lead decides: `jfoltz34/Finalizationinator` in production; tests use only the GitHub mock | env var |
| D14 | Migration and dashboard setup (plan §5 "D10") | Default until the lead decides: performed by the owner from the README and `/guide/`, not by the team; until then sign-in fails cleanly | — |
| D15 | Claude spend (plan §5 "D11") | Default until the lead decides: set a monthly spend limit in the Claude Console before adding `ANTHROPIC_API_KEY`; agent prompts carry up to ~200 KB of knowledge each (prompt-cached after the first call) | — |
| D16 | HS256 tokens | **Decided:** stay refused (only ES256/RS256 are accepted, ADR-006). Rotating the project to **asymmetric JWT signing keys** (ES256) is a **hard go-live prerequisite**; with legacy HS256 every request is `401` ([11](11-supabase-auth.md) V8 **[verify on the live project]**) | new ADR |
| D17 | Sign-out | **Decided:** `signOut({ scope: "global" })`, falling back to `signOut({ scope: "local" })` if the global call fails, so the device is always signed out | front-end change |
| D18 | First super_admin order | **Decided:** the user enrols and verifies TOTP **before** the owner promotes them (fixes the D7/D14 order text) | runbook change |
| D19 | Redirect URLs | **Decided:** exact entries only (`https://<site>/auth/?mode=callback`, `…/auth/?mode=reset`, and the same two for `http://localhost:8888`); no `/**` wildcard anywhere (SEC-AUTH-12) | dashboard + security review |
| D20 | Function time limit | **Decided:** `FUNCTION_TIME_LIMIT_MS` defaults to `26000`; the owner sets it from the real Free-plan synchronous limit **[verify on docs.netlify.com]** (accepted range 2000–900000) | env var |
| D21 | Origin check in production | **Decided:** the expected origin is `SITE_URL`, a fixed production origin the owner sets in Netlify (`URL` may be build-time only **[verify]**). Missing or unparsable in production → `503 config_error` ([13 §2.5](13-app-contract.md)) | env var |
| D22 | Claude model fallbacks | **Decided:** no server-side model fallbacks; a refusal or upstream error is reported to the user as is | new ADR |
| D23 | `anthropic-version` header | **Decided:** `2026-10-21` **[verify against the Claude API docs]** | code change |
| D24 | Commit-message trailer check | **Decided** (security-expert approved, D5 ruling): refuse only messages matching `/^\s*(agent\|proposal\|approved-by\|reviewed-by\|acked-by\|tested-by\|signed-off-by\|co-authored-by)\s*:/i`, replacing the broad `^[A-Za-z-]+:\s`. The message is one line with no control characters and the server appends its trailers after a blank line, so it can never become a trailer; the broad rule refused normal Conventional Commits subjects (`fix: …`). docs/07 SEC-AI-03, docs/13 §4.11, `_lib/tools.mts` | security review |
| D25 | `authfail` rate limit | **Decided** (security-expert): counts only `401`s for a bad token (shape, `alg`, unknown `kid`, bad signature, wrong claims, getUser rejects), per IP, **30 per 10 min**; an expired token is **not** counted (`exp` is checked before any network call, and every signed-in tab sends one when its session lapses). Requests with no IP share one `noip` bucket. docs/13 §2.6 | security review |
| D26 | Who may step a job | **Decided:** jobs are shared among super_admins; no `createdBy` restriction on step, get or cancel (small trusted team). Recorded as an accepted risk in docs/07 (security-expert D2-7) | security review |
| D27 | Truncated diffs | **Decided** (security-expert D2-2, the stricter option): a proposal whose diff was truncated (> 200 KB per file) **cannot be approved**: `422 diff_truncated`, refused before the lease, no `approve_attempt` event. The human must be able to see the whole change. docs/13 §2.4, §4.9 step 6 | security review |
