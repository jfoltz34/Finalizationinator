# Supplement Export QA

An installable web app (PWA) for the QA department of a dietary-supplement manufacturer in Tampa, FL. It compiles export documentation and Ministry of Health / regulator requirements for gummies, capsules and softgels going to Europe and Asia, and hosts an **Agent Console** where a team of AI agents can be chatted with and can propose changes to this repository. A proposal is committed **only after a `super_admin` clicks Approve** (straight to `main`, which deploys production: [ADR-001](docs/decisions.md)).

Regulatory content is research, not legal advice. Every requirement carries a source and a `last_verified` date and is signed off by the human QA lead. Unconfirmed facts are marked **[verify]**.

**Architecture:** static front end (Vite multi-page app, vanilla JS) on the Netlify CDN, plus Netlify Functions under `/api/*`, Netlify Blobs for state, Supabase Auth for sign-in. No other servers. Details: [docs/04](docs/04-netlify-architecture.md). Binding decisions: [docs/decisions.md](docs/decisions.md) (ADR-001 to ADR-006). API contract: [docs/13](docs/13-app-contract.md). Security: [docs/07](docs/07-agent-console-security.md). Supabase and the owner checklist: [docs/11](docs/11-supabase-auth.md).

## Pages

| Path | What it is | Who |
|------|------------|-----|
| `/` | Home | everyone |
| `/auth/` | Sign in, sign up, forgot and reset password, Google callback, TOTP enrol and verify (`?mode=signin\|signup\|forgot\|reset\|callback\|mfa`) | everyone |
| `/agents/` | The Agent Console: list agents, chat, jobs, proposals, Approve | `super_admin` with TOTP (`aal2`) |
| `/how-it-works/` | How the app and the agent team work | everyone |
| `/resources/` | Regulator and reference links | everyone |
| `/guide/` | Owner and user guide | everyone |

Page guards are UX only. Every Function except `GET /api/health` verifies the token and reads the caller's role fresh on every request.

## Run it locally

Needs Node 22.18 or newer. Nothing here calls the real Anthropic API, the real GitHub repo or the live Supabase project: tests use mocks on loopback ports.

```bash
npm ci                    # install exactly what package-lock.json says
npm run mocks             # terminal 1: Supabase mock 54321, Anthropic mock 54322, GitHub mock 54323
npm run start:test        # terminal 2: build against the mocks, then the local runner on http://localhost:8888
```

`npm run start:test` is the same with the dummy test values forced (loopback mock URLs, fake keys, `CONTEXT=dev`; see `tests/setup/env.test.mjs`): it builds against the mocks and starts the runner on http://localhost:8888. Use `npm run start:e2e` instead when you want the build to use the environment you already have (Playwright does this).

To sign in locally, use the mock users from `tests/setup`/docs/10 (`user@test.local`, `admin@test.local`).

The Playwright config does all of this for you (`npm run test:e2e` starts the mocks and the app itself).

| Command | What it does |
|---------|--------------|
| `npm ci` | Install |
| `npm run build` | Build `dist/`: agents, Vite, `dist/_headers` (CSP and other headers), then `scan:dist` |
| `npm start` | Local runner on port **8888**: serves `dist/`, routes `/api/*` to `netlify/functions/*.mts`, local Blobs. Local only |
| `npm run start:test` | `build` against the mocks (dummy test values forced), then `start` |
| `npm run start:e2e` | `build` then `start`, using the environment it is given (Playwright uses this) |
| `npm run dev` | Vite dev server on port 5173 with hot reload; `/api` is proxied to 8888 |
| `npm run mocks` | The three mocks (Supabase, Anthropic, GitHub) |
| `npm test` | Vitest: auth, chat and console function tests |
| `npm run test:mocks` | Smoke test of the mocks with the real supabase-js |
| `npm run test:scripts` | Unit tests of `scan-dist` and `write-headers` |
| `npm run test:e2e` | Playwright: desktop Chromium, iPhone 13 and Pixel 7 emulation (all Chromium). Set `PW_CHROMIUM=/path/to/chromium` if the browser is not installed; never run `playwright install` here |
| `npm run scan:dist` | Fail if `dist/` holds a secret, a forbidden name or a JWT-shaped string |

`netlify dev` is not used: its edge-function bootstrap needs network access that locked-down machines lack. `scripts/dev-local.mjs` replaces it for local work only and refuses to run with `CONTEXT=production`. Read [docs/04 section 7](docs/04-netlify-architecture.md) for what it does and does not do.

## Deploy (Netlify Free plan, [ADR-002](docs/decisions.md))

**Do these in order. Agents document; the owner performs them.** Never paste a key into a file, chat or commit.

1. **Create the Netlify site from this GitHub repo.** Production branch `main`. Build command `npm run build`, publish directory `dist`, functions `netlify/functions` (these are already in `netlify.toml`). A push to `main` deploys production, and every Approve is a push.
2. **Netlify UI settings** (details and [verify] notes: [docs/04 section 9.1](docs/04-netlify-architecture.md)):
   - Deploy Previews and branch deploys: **OFF** (production branch only). Previews share Blobs and the Supabase project and are not in the Supabase redirect allow-list.
   - Secret scanning: keep it **on**. `netlify.toml` exempts only the four public Supabase names with `SECRETS_SCAN_OMIT_KEYS`.
   - The allowed Origin and all redirects come from the fixed `SITE_URL`, never from `URL` or `DEPLOY_PRIME_URL`.
3. **Supabase (owner steps, once)**: section "Supabase owner steps" below.
4. **Set the environment variables** below (Site configuration, Environment variables). Then deploy.
5. **After the first deploy:** run the live checks (section below), read the real Free-plan function time limit, set `FUNCTION_TIME_LIMIT_MS`, and record the number in `docs/decisions.md`.

### Environment variables

Set in Netlify. "Builds" variables are read by `npm run build` and inlined into the browser bundle: **public values only**. "Functions" variables are read at run time by the Functions and never reach the browser. Never give a secret a `VITE_`, `PUBLIC_` or `NEXT_PUBLIC_` prefix.

| Name | Scope | Secret flag | Required | Example placeholder / value |
|------|-------|-------------|----------|------------------------------|
| `VITE_SUPABASE_URL` | Builds | no (public) | yes | `https://hifazyjrnbhkchlrzyqq.supabase.co` (not secret) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Builds | no (public by design) | yes | `sb_publishable_<from Supabase, Settings, API Keys>` |
| `SUPABASE_URL` | Functions | no | yes | exactly `https://hifazyjrnbhkchlrzyqq.supabase.co` in production, or every gated request fails with 503 |
| `SUPABASE_PUBLISHABLE_KEY` | Functions | no | yes | same publishable key |
| `SITE_URL` | Functions | no | yes in production | `https://<primary site URL>` (custom domain if it is primary). The production Origin check compares against it; a request from any other host gets 403 on POST; unset gives 503 |
| `ANTHROPIC_API_KEY` | Functions | **yes** | for chat and jobs | `<Anthropic API key>`. Set a spend limit in the Anthropic console first |
| `GITHUB_TOKEN` | Functions, **production context only** | **yes** | for Approve and repo reads | `<fine-grained PAT>`: Contents read/write on this repo only, expiry 90 days or less ([ADR-003](docs/decisions.md)). No other permission |
| `GITHUB_REPO` | Functions | no | no | `jfoltz34/Finalizationinator` (the default) |
| `REQUIRE_AAL2` | Functions | no | no | unset or `true`. Exactly `false` is an audited break-glass; it never unlocks Approve |
| `SUPABASE_JWT_VERIFY` | Functions | no | no | `auto` (default); `jwks` or `getuser` to force one |
| `FUNCTION_TIME_LIMIT_MS` | Functions | no | no | leave **unset** (default `26000`) until the Free-plan limit is read after the first deploy ([verify]); then set it |
| `OPENFDA_API_KEY`, `DATAWEB_TOKEN` | Functions | yes | not in this build | belong to the data-API proxies, not built yet |

**Test-only variables: never set in Netlify.** `ANTHROPIC_BASE_URL`, `GITHUB_API_URL`, `ALLOW_TEST_APPROVE`, plus the local `CONTEXT=dev` and `URL=http://localhost:8888`. In production the base-URL overrides are ignored and audited, and Approve refuses unless `CONTEXT` is `production`.

**Provided by Netlify, do not set:** `CONTEXT` (`production`, `deploy-preview`, `branch-deploy`), `NETLIFY`, `SITE_ID`. If `CONTEXT` is missing the code treats a Netlify run (`NETLIFY=true` or `SITE_ID` set) as production, and anything else as `dev`. Outside production the Origin check uses `DEPLOY_PRIME_URL`, then `URL`; in production only `SITE_URL`.

**Forbidden names, never set anywhere:** `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `APP_PASSWORD_HASH`, `SESSION_SECRET`. The build fails if any is set, and the Functions return 503 `config_error`. Remove `APP_PASSWORD_HASH` and `SESSION_SECRET` if they exist from the old password gate.

The Supabase secret key, the `service_role` key and the JWT secret are never used. Only the project URL and the publishable key are. The Google OAuth client secret lives only in the Supabase dashboard.

**Why previews get no secrets:** keep Deploy Previews off (above). If per-context values are available on Free **[verify]**, set `GITHUB_TOKEN` for the Production context only.

### Supabase owner steps

The full checklist with every dashboard setting, source and wording is [docs/11 section 7](docs/11-supabase-auth.md). Short version:

1. **Apply the migration yourself.** Supabase Dashboard, SQL Editor, paste `supabase/migrations/20261212000000_profiles.sql`, Run. The build never applies it. Check RLS is on and only `authenticated` has `SELECT` on `public.profiles` (docs/11 section 7.1). The migration already backfills users who existed before it ran, so no separate backfill is needed.
2. **Rotate to asymmetric JWT signing keys: a hard prerequisite before go-live.** Settings, JWT Keys, migrate and rotate to the new ES256 key, wait at least 1 h 15 min, then revoke the legacy secret. The API refuses HS256 tokens, so on a project still signing with the legacy secret every API call returns 401. Check: the `alg` in an access token header must be `ES256` (live check V8).
3. **URL Configuration.** Site URL: the production site URL. Redirect URLs, exact entries only, no wildcards:
   - `https://<production site>/auth/?mode=callback`
   - `https://<production site>/auth/?mode=reset`
   - `http://localhost:8888/auth/?mode=callback`
   - `http://localhost:8888/auth/?mode=reset`
4. **Sign-in providers.** Email on, Confirm email on, anonymous sign-ins off, manual linking off, minimum password length 12.
5. **Google.** In Google Cloud create a Web application client. Authorized redirect URI: `https://hifazyjrnbhkchlrzyqq.supabase.co/auth/v1/callback`. Authorized JavaScript origin: the production site URL. Paste the client ID and secret into the Supabase Google provider only.
6. **Multi-factor.** TOTP enrolment and verification enabled.
7. **Custom SMTP** with your provider and a sender domain (SPF, DKIM, DMARC). Required before real users: the built-in email sender is limited to a few emails per hour to team members only.
8. **CAPTCHA off** (the CSP forbids a third-party script). Leave the email templates at their defaults. Disable the legacy `anon` and `service_role` keys once nothing uses them.
9. Copy the **publishable key** into the two Netlify variables above. Do not create or use a secret key.

### First super_admin

Only the owner does this, in the Supabase SQL editor. There is no promote endpoint ([ADR-005](docs/decisions.md)). A new account is `user` and reaches only the static pages and `/api/me`.

1. The person signs up (email or Google) at `/auth/`, confirms their email and signs in.
2. **They enrol TOTP first** at `/auth/?mode=mfa` (QR code or secret in an authenticator app) and enter the 6-digit code. Do this before promotion.
3. Owner: Dashboard, Authentication, Users, copy the person's **User UID**. Check the factor: `select factor_type, status from auth.mfa_factors where user_id = '<uuid>';` must show `totp` and `verified`.
4. Owner promotes: `update public.profiles set role = 'super_admin' where id = '<uuid>' returning id, role;` and expects exactly one row. Zero rows means a wrong uuid or a failed signup trigger: check the user in Authentication, Users and copy the UID again (docs/11 section 7.1).
5. Log it in the assignment log in [docs/11 section 6](docs/11-supabase-auth.md) (uuid only, no email or name) in a reviewed session.
6. The person opens `/agents/`. Each new sign-in asks for a code, and each Approve asks for a fresh code (valid 10 minutes). Lost authenticator: docs/11 section 9.

### Live checks after the first deploy

Smoke test: the home page loads, sign-in works, `/api/health` returns `{"ok":true}`, an `/api/*` call without a token returns 401, `/agents/` lists agents for the `super_admin`. Also run `curl -sI https://<site>/` and confirm: the CSP has `connect-src 'self' https://hifazyjrnbhkchlrzyqq.supabase.co`, and there is exactly one `Strict-Transport-Security` header. The Supabase live checks V1 to V8 are in [docs/11 section 10](docs/11-supabase-auth.md).

## Rollback

Every Approve is a push to `main`, so a bad change is live within minutes.

1. Netlify, Deploys, pick the last good deploy, **Publish deploy**. This is instant.
2. Then `git revert <sha>` on `main` so Git matches what is live. Do not leave the site on an old deploy while `main` is ahead: the next push redeploys the bad code.
3. Find the cause. If the GitHub token leaked: revoke it first, then rotate, redeploy, audit usage. Rotation for any secret: create the new value, update the env var, redeploy, revoke the old one.
4. Locked out of the console because of a lost authenticator: docs/11 section 9 (delete the factor in the dashboard; `REQUIRE_AAL2=false` is the last resort and never unlocks Approve).

Calendar reminder: `GITHUB_TOKEN` expires in 90 days or less. The app shows "GitHub token expired, rotate it" on a 401.

## Free-plan limits and what is still [verify]

docs.netlify.com was not reachable while this was built, so these come from package metadata and older notes. Confirm each on the official page and record the result in `docs/decisions.md`.

| Item | Status |
|------|--------|
| Synchronous function time limit | **[verify]** `@netlify/functions` 7.0.0 says 30 s as a library default; older notes say 10 s default and 26 s maximum. `FUNCTION_TIME_LIMIT_MS` defaults to 26000: a value that is too high fails gracefully, too low cripples chat. Read the real number after the first deploy and set it. https://docs.netlify.com/build/functions/overview/ |
| Streaming responses | **[verify]** assumed the same limit |
| Background functions | **[verify]** not relied on; long jobs use the browser-driven step loop ([ADR-002](docs/decisions.md)) |
| Per-context env var values and the secret flag | **[verify]** on Free. The code checks `CONTEXT === "production"` regardless |
| Declarative rate-limit rules | **[verify]** not used; limits are Blobs counters |
| Monthly caps (function invocations, bandwidth, build minutes), one concurrent build | **[verify]** the site can pause when exceeded; watch usage in the Netlify UI. https://www.netlify.com/pricing/ |
| Scheduled functions for 30-day job cleanup | **[verify]** |
| Secret-scan exemption name `SECRETS_SCAN_OMIT_KEYS` | **[verify]**; if the first build fails on the public key, check the name |
| Supabase Free plan: pause after inactivity, which Auth settings are paid | **[verify]** https://supabase.com/pricing (docs/11 V7) |

## The agent team

Agents are defined in `.claude/agents/` with playbooks in `.claude/skills/`; each has a knowledge folder in `knowledge/<name>/`. Roster: [docs/expert-roster.md](docs/expert-roster.md). Changes to `.claude/**`, `netlify/**`, `supabase/**`, `netlify.toml`, `.github/**`, `package.json`, `public/sw.js`, `src/app/**` and `src/pages/home/**` are made only in reviewed sessions, never through Console Approve.
