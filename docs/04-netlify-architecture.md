# 04 - Architecture: static Netlify site, Netlify Functions, Supabase Auth

> Binding: ADR-001 (Approve = one commit to `main` = production deploy), ADR-002 (Free plan), ADR-003 (fine-grained PAT), auth baseline B-1..B-10 and build baseline L-1..L-12 (Supabase Auth replaces the shared password gate).
> Sources: `knowledge/netlify-engineer/docs/` (read 2026-12-12 from npm packages and the CLI docs; docs.netlify.com was not reachable). Anything from memory is marked **[verify]**.
> We run no servers. Managed services: Netlify, Supabase, GitHub, Anthropic.

## 1. Shape
```
Browser / installed PWA  (static files from the Netlify CDN; tokens in localStorage)
   |  1. sign up / sign in / MFA / Google (PKCE)       -> Supabase Auth  (https://<ref>.supabase.co/auth/v1)
   |  2. Authorization: Bearer <access_token>, same-origin fetch
   v
Netlify Functions  /api/*   (Web Request/Response, one file per route in netlify/functions/*.mts)
   |-- every route except GET /api/health: requireUser (JWKS, getUser fallback) then requireRole (profiles.role read live)
   |-- Supabase: GET /auth/v1/.well-known/jwks.json, GET /auth/v1/user, PostgREST /rest/v1/profiles
   |           (publishable key + the caller's JWT; RLS returns only the caller's row)
   |-- Anthropic: POST ${ANTHROPIC_BASE_URL || https://api.anthropic.com}/v1/messages  (SSE, fetch, no SDK)
   |-- GitHub:    ${GITHUB_API_URL || https://api.github.com}  (Git Database API, one commit, force:false)
   v
Netlify Blobs  (stores: cache, jobs, proposals, audit, ratelimit; keys prefixed with the deploy context)
GitHub repo (source of truth) -- push to main => Netlify production deploy
```
The browser calls only `/api/*` (same origin) and the Supabase origin. CSP `connect-src 'self' <Supabase origin>` enforces that. Claude and GitHub are never called from the browser.

## 2. Repository layout (as built)
```
index.html, auth/, agents/, how-it-works/, resources/, guide/   Vite multi-page entries (vite.config.js lists them; a missing page is skipped with a warning)
src/app/, src/pages/<page>/, src/styles/                         front-end code (B-series tasks)
public/                                                          sw.js, manifest, icons (copied as-is to dist/)
netlify/functions/*.mts                                          one route per file, `export const config = { path }`
netlify/functions/_lib/                                          shared code (auth, rate limit, models, errors)
netlify/functions/_generated/agents.json                         written by scripts/build-agents.mjs, gitignored
scripts/build-agents.mjs                                         agents -> agents.json (owner: B3)
scripts/write-headers.mjs                                        dist/_headers with the CSP (L-8)
scripts/dev-local.mjs                                            local runner (section 7)
supabase/migrations/                                             SQL, written by us, applied by the owner
netlify.toml, package.json, vite.config.js                       config (changed only in reviewed sessions)
```
`dist/` is the publish directory. `netlify/**` and `netlify.toml` are on the Console deny-list.

## 3. Build and `netlify.toml`
- `npm run build` = `build:agents` -> `vite build` -> `node scripts/write-headers.mjs` -> `npm run scan:dist`.
  - `build:agents` runs `scripts/build-agents.mjs` if the file exists. If it is missing it is skipped locally with a warning and **fails the build on Netlify** (`NETLIFY` is set), so a deploy can never ship without `agents.json`.
  - `write-headers` takes the Supabase origin from `VITE_SUPABASE_URL` (process env first, then Vite's `.env*` files). It fails the build if the value is missing, is not an origin-only http(s) URL, or is `http` on a host other than localhost. When `CONTEXT === "production"` it must be exactly `https://hifazyjrnbhkchlrzyqq.supabase.co` (SEC-ENV-04). Mocks therefore work locally and production gets the project URL.
- `netlify.toml` holds: build command, `publish = "dist"`, functions dir and `node_bundler = "esbuild"`, `NODE_VERSION`, `SECRETS_SCAN_OMIT_KEYS` (names only), and the non-CSP headers (`X-Content-Type-Options`, `Referrer-Policy: same-origin`, `Permissions-Policy`), `/sw.js` `Cache-Control: no-cache`, and the manifest MIME type. **No CSP and no secrets in it.** The CSP lives only in `dist/_headers`, so there is one policy, not two (header precedence between rules is **[verify]**).
- Functions route themselves with `config.path` (no `/api/*` redirect). Files read at runtime (anything not imported) must be listed in `[functions] included_files`; `agents.json` is imported statically, so none are needed today.

CSP written by `write-headers.mjs` is the exact value of `docs/07-agent-console-security.md` SEC-HDR-01 (`<origin>` = Supabase origin):
```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' <origin>;
worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self';
require-trusted-types-for 'script'
```
The same `/*` rule in `dist/_headers` also carries SEC-HDR-02: `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, `Cross-Origin-Opener-Policy: same-origin`, `Strict-Transport-Security: max-age=63072000; includeSubDomains` (no `preload`). `netlify.toml` keeps only `/sw.js` (`no-cache`) and the manifest MIME type, so no header is set in two places.

**Build guards.**
- `write-headers.mjs` fails the build if any of `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `APP_PASSWORD_HASH`, `SESSION_SECRET` is set in the environment or in a Vite `.env*` file (SEC-ENV-05; the message lists names only).
- `scripts/scan-dist.mjs` (`npm run scan:dist`, chained at the end of `build`) fails on, anywhere in `dist/`: `sb_secret_`, `service_role`, `SERVICE_ROLE`, `SUPABASE_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `JWT_SECRET`, `APP_PASSWORD_HASH`, `SESSION_SECRET`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `sk-ant-`, `github_pat_`, `ghp_`, any JWT-shaped string, the value (12+ chars) of any env var whose name ends in SECRET/TOKEN/PASSWORD/API_KEY/HASH/_KEY, a `dist/_headers` without exactly one CSP, and any `src/` or `netlify/` file that imports from `tests/mocks` (a path string such as an allow-list entry is fine). Only the `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` values are exempt, and each is **validated before it is trusted**: the key must match `^sb_publishable_` (so an `sb_secret_` key or a legacy JWT anon key in that variable fails the scan instead of being whitelisted), and the URL must be an https origin with no path (loopback `http` only when `CONTEXT` is not `production`; in production exactly the pinned project origin). Tests: `npm run test:scripts` (`scripts/scan-dist.test.mjs`, dummy values built at runtime). Exception: guard code that rejects secret keys is allowed in exactly three shapes (`startsWith("sb_secret_")` as in supabase-js 2.120.0, `/^sb_secret_/` and `/service_role/`); an actual `sb_secret_<chars>` literal still fails. Output names the file and rule, never the matched value.

Consequences for the front end: no inline `<script>`, no `style="..."` attributes or inline `<style>` blocks (use classes and CSS files), no third-party hosts. Remote images such as a Google avatar are blocked by `img-src`; the UI must show initials instead. `require-trusted-types-for 'script'` makes Chromium throw on `innerHTML`-style sinks (drop it only with `security-expert` sign-off if a dependency trips it). Loosening any directive needs `security-expert` sign-off. Hashed files in `/assets/*` get `Cache-Control: immutable`.

## 4. Deploys, contexts, rollback
- The site is linked to GitHub. A push to `main` deploys production (ADR-001); every Approve is a production deploy.
- Rollback: Netlify -> Deploys -> previous deploy -> **Publish deploy** (instant), then `git revert <sha>` so Git matches, then find the cause.
- Deploy Previews and branch deploys: no `GITHUB_TOKEN`; Approve refuses unless `CONTEXT === "production"` (or the test-only `ALLOW_TEST_APPROVE=1` with `GITHUB_API_URL` set, L-12). Blobs stores are site-wide across contexts, so every key is prefixed with `deploy.context` (docs/07 section 4a).
- **Previews and sign-in (D6):** the Supabase redirect allow-list holds only the production site URL and `http://localhost:8888` (and `:5173` for `npm run dev`). Deploy Preview URLs are not on it, so email-confirmation, password-reset and Google redirects do not work on previews. That is intended: previews are for looking at pages, not for signing in. Do not add wildcard redirect URLs.
- Free plan ([ADR-002](decisions.md)): one concurrent build; watch function invocations, bandwidth and build minutes in the Netlify UI. Limits, background-function availability and the synchronous timeout are **[verify]**: the `@netlify/functions` 7.0.0 package exports `SYNCHRONOUS_FUNCTION_TIMEOUT = 30` s, older docs said 10 s default / 26 s max. Keep every step well under 10 s until confirmed on https://docs.netlify.com/build/functions/overview/.

## 5. Environment variables
Set in the Netlify UI (Site configuration -> Environment variables) or `netlify env:set`. Names and placeholders: `.env.example`. **Never put a value in the repo, `netlify.toml`, a commit or chat.**

| Name | Where it is read | Netlify scope | Contexts | Secret flag | Notes |
|------|------------------|---------------|----------|-------------|-------|
| `VITE_SUPABASE_URL` | build (`vite build`, `write-headers`) -> bundle + CSP | Builds | all | no | Public. Project URL. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | build -> bundle | Builds | all | no | Public by design (B-3). Value never in the repo. |
| `SUPABASE_URL` | Functions | Functions | all | no | Same value as the VITE_ one. |
| `SUPABASE_PUBLISHABLE_KEY` | Functions | Functions | all | no | Used with the caller's JWT, never alone. |
| `ANTHROPIC_API_KEY` | Functions | Functions | production (+ previews only if chat is wanted there) | yes | Set a spend limit in the Anthropic console. |
| `GITHUB_TOKEN` | Functions (approve) | Functions | **production only** | yes | Fine-grained PAT, Contents R/W, this repo, <= 90 days (ADR-003). |
| `GITHUB_REPO` | Functions | Functions | production | no | `owner/repo`. |
| `SITE_URL` | Functions | Functions | production | no | **Fixed origin of the primary site URL** (e.g. `https://<site>.netlify.app` or the custom domain). The production Origin check compares against this only (docs/13 section 2.5). Unset in production = every POST fails with 503 `config_error`. |
| `FUNCTION_TIME_LIMIT_MS` | Functions | Functions | all | no | Deadline for chat and Approve. Default 26000 (Rowan decision). Owner sets the real Free-plan number after the first deploy (section 9.2). |
| `REQUIRE_AAL2` | Functions | Functions | all | no | Default `true`; `false` is break-glass and audit-warns on every console call (L-10). |
| `SUPABASE_JWT_VERIFY` | Functions | Functions | all | no | `auto` (default) / `jwks` / `getuser` (L-11). |
| `OPENFDA_API_KEY`, `DATAWEB_TOKEN` | Functions | Functions | production | yes | Only if the data proxies are built. |
| `ANTHROPIC_BASE_URL`, `GITHUB_API_URL`, `ALLOW_TEST_APPROVE` | tests only | **never set in Netlify** | - | - | Honoured only when `CONTEXT !== "production"` (L-7). |

Never configured anywhere: the Supabase secret key, `service_role` key, JWT secret, Google OAuth client secret (that lives only in the Supabase dashboard). Retired by the Supabase switch: `APP_PASSWORD_HASH`, `SESSION_SECRET` (remove them from Netlify if they were ever set).

Per-context values and the secret flag may be gated on Free **[verify]** (G3 in `knowledge/netlify-engineer/docs/07-gaps-and-verify.md`). If they are, the code-level `CONTEXT === "production"` check on Approve is the control, not the UI setting.

### Secret scanning and the publishable key
Netlify's secret scan looks for env var values in the build output and fails the build on a match **[verify]**. The Supabase URL and publishable key are inlined into the JS bundle on purpose, so the scan would trip on them. `netlify.toml` sets `SECRETS_SCAN_OMIT_KEYS` to exactly those four names (the documented exemption variable; **[verify the name and comma-separated format on https://docs.netlify.com/security/secure-access-to-sites/secrets-scanning/]**). Scanning stays on for everything else (`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`). CI also greps `dist/` for each secret name and for `sk-ant-`, `github_pat_`, `sb_secret_`, `service_role`. Keep the scan on: do not set `SECRETS_SCAN_ENABLED=false`.

## 6. Netlify Blobs
Stores `cache`, `jobs`, `proposals`, `audit`, `ratelimit`; strong consistency for all but `cache`. Details and the lock pattern: skill `netlify-blobs`, `knowledge/netlify-engineer/docs/02-blobs-api.md`. Records carry `userId` (the Supabase `sub`) and role (B-8). Clean up job data after 30 days with a scheduled function (availability on Free **[verify]**).

## 7. Local runner and test ports
`netlify dev` is the normal tool, but its edge-function bootstrap downloads a runtime and fails offline or behind a locked-down proxy (verified in the build sandbox: `netlify dev --offline` serves the page and function but then dies with `fetch failed`). So the repo ships `scripts/dev-local.mjs`:

| Command | What it does |
|---------|--------------|
| `npm install` / `npm ci` | install (no install hooks; no `playwright install`, Chromium comes with the machine) |
| `npm run build` | build `dist/` and `dist/_headers` |
| `npm start` | local runner on **http://localhost:8888**: serves `dist/` with `_headers` + `netlify.toml` headers; routes `/api/*` to `netlify/functions/*.mts` by `config.path` / `config.method`; Netlify Blobs via the official local `BlobsServer` (temp dir, never production) |
| `npm run start:built` | `build` then `start` |
| `npm run dev` | Vite dev server on **5173** with HMR; `/api` is proxied to 8888, so run `npm start` too when you need functions |
| `npm run start:e2e` | `npm run build` then the runner, reading the env it is given (Playwright `webServer.env` = `TEST_ENV`, so the bundle, CSP and functions all point at the mocks on 127.0.0.1). Use as `PW_APP_COMMAND` |
| `npm run test:scripts` | `node --test scripts/scan-dist.test.mjs`: scan and header unit tests |
| `npm run scan:dist` | bundle and secret scan of `dist/` (also the last step of `build`) |
| `npm run mocks` | Supabase (54321), Anthropic (54322), GitHub (54323) mocks from `tests/mocks/start-all.mjs` |
| `npm test` | Vitest (`vitest run`) |
| `npm run test:mocks` | `node --test tests/mocks/smoke.mjs` |
| `npm run test:e2e` | `playwright test --trace off` against 8888 (`@playwright/test` 1.63.0 matches the preinstalled Chromium; set `PW_CHROMIUM=/opt/pw-browsers/chromium` if needed) |

Local environment: `ENV_FILE=<dotenv file> npm start` loads a file (already-set variables win; values are never printed). Test mode: put the test block of `.env.example` in an untracked `.env.test`, build with `VITE_SUPABASE_URL=http://localhost:54321 npm run build` (the CSP then allows the mock origin) and run `ENV_FILE=.env.test npm start` with `npm run mocks` in another terminal.
The runner binds to 127.0.0.1, refuses to start when `CONTEXT=production` (checked again after `ENV_FILE` is loaded), and is never run by Netlify. Relative imports inside functions need explicit extensions (`./_lib/auth.mts`) because Node strips types itself (Node >= 22.18). A fresh `npm run build` is needed after front-end changes; function edits need a runner restart.
`netlify dev` still works on an unrestricted machine: `npx netlify-cli dev` (not a dependency of this repo, to keep installs small).

## 8. Limits that shape the design [verify all]
| Kind | Value | Status |
|------|-------|--------|
| Synchronous function | 10 s default / 26 s max (old docs); 30 s (package constant) | **[verify]** keep steps under 10 s |
| Background functions (15 min) | availability on Free unknown | **[verify]**; the step loop is the default (ADR-002) |
| Payload | ~6 MB sync | **[verify]** |
| Scheduled functions | Free availability, interval | **[verify]** |
| Declarative rate-limit rules | Free availability | **[verify]**; Blobs counters are primary |

## 9. Answers for the security review (all **[verify]**: docs.netlify.com was not reachable from the build sandbox, so these come from memory; check each on the URL given before relying on it)

| Question | Answer | Check at |
|----------|--------|----------|
| `URL` and `DEPLOY_PRIME_URL` per context | `URL` is the site's primary URL (custom domain if set, else `https://<site>.netlify.app`) in **every** context. `DEPLOY_PRIME_URL` is the URL of the deploy being built: production = same as `URL`; Deploy Preview = `https://deploy-preview-<PR number>--<site>.netlify.app`; branch deploy = `https://<branch>--<site>.netlify.app`. `DEPLOY_URL` is the unique per-deploy URL (`https://<deploy id>--<site>.netlify.app`). These are build-time variables; whether they exist at function runtime is unconfirmed. **Design rule: never derive the allowed Origin or any redirect target from them. Use the fixed site URL (`SITE_URL`) and the Supabase allow-list.** | https://docs.netlify.com/build/configure-builds/environment-variables/ (read-only variables) |
| Keep `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` out of Deploy Previews on Free | 1) Preferred and plan-independent: **turn Deploy Previews and branch deploys off** (Site configuration -> Build & deploy -> Branches and deploy contexts: production branch only; PRs "no previews"). Then no non-production build or function exists to leak to. 2) If previews are wanted: give each secret a value for the Production context only (Environment variables -> "Different value for each deploy context"). Availability of per-context values and the secret flag on Free is unconfirmed (gap G3). 3) Whatever the UI allows, the code is the control: Approve refuses unless `CONTEXT === "production"` (SEC-CTX-02), and the chat and job functions should return 503 when `CONTEXT !== "production"` and no test override is active, so a stray key in a preview cannot be spent. | https://docs.netlify.com/build/environment-variables/overview/ ; https://docs.netlify.com/deploy/deploy-overview/ (deploy contexts) |
| Do fork-PR previews get secrets? | Unconfirmed. Netlify documents a fork-PR setting for Deploy Previews and says variables are withheld from untrusted fork builds, but I could not confirm the exact rule for Free. Treat a fork PR as running attacker code at build time. Mitigation: previews off (row above); keep the repo private or restrict who may open PRs; never put production values in an "all contexts" variable. | https://docs.netlify.com/deploy/deploy-previews/ (fork pull requests section) |
| Does Netlify send HSTS itself? | I recall Netlify adds `Strict-Transport-Security` on `*.netlify.app` and on custom domains with its managed certificate, but the exact value and when it applies are unconfirmed. We set our own HSTS in `_headers` (no `preload`), so the answer does not block us. Confirm with `curl -sI https://<site>/` after the first deploy and check there is a single header, not two. | https://docs.netlify.com/manage/domains/secure-domains-with-https/ |
| Does `_headers` apply to function responses? | Treat it as **no**: Netlify custom headers are documented for files served from the CDN, and I do not know that they apply to function output (even via `config.path`). So every `/api/*` response sets `Cache-Control: no-store`, `X-Content-Type-Options` and `Content-Type` itself (SEC-HDR-03; `health.mts` does). The CSP is irrelevant to JSON responses. | https://docs.netlify.com/manage/routing/headers/ |
| Is `SECRETS_SCAN_OMIT_KEYS` needed for the VITE_ publishable values? | Probably yes, as a precaution. The scan matches env var **values** against the build output, and these values are inlined into the bundle on purpose. I could not confirm whether Netlify skips variables that are not flagged secret, or `VITE_`-prefixed ones. The omit list is harmless (4 names, no values, scanning stays on for everything else). After the first Netlify build you can try removing it: if the build passes, delete it; if the scan fails, keep it. Our own `scan:dist` still checks that no other secret reaches `dist/`. | https://docs.netlify.com/security/secure-access-to-sites/secrets-scanning/ |

`/api/health` returns exactly `{"ok":true}` (docs/13 section 4.1, docs/07 ABUSE-40): no commit, no context, no env information. GET only, `no-store`, nosniff.

### 9.1 Settings to record in the Netlify UI (owner, first deploy)
1. Deploy Previews and branch deploys: **OFF** (production branch only). With them off, no non-production build ever holds `ANTHROPIC_API_KEY` or `GITHUB_TOKEN`.
2. In production the allowed `Origin`, auth redirects and links come from the fixed `SITE_URL` (and the Supabase redirect allow-list), **never** from `URL`, `DEPLOY_URL` or `DEPLOY_PRIME_URL`. (Outside production the code falls back to `DEPLOY_PRIME_URL`, then `URL`, only so previews and local runs work; previews are off anyway.)
3. After the first deploy run `curl -sI https://<site>/` and confirm exactly **one** `Strict-Transport-Security` header (ours; Netlify may add its own).
4. `SECRETS_SCAN_OMIT_KEYS` (in `netlify.toml`) lists only the four public names: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`. Never add a secret name to it.

### 9.2 Function time limits and the Origin check
| Item | Answer | Status |
|------|--------|--------|
| (a) Synchronous function limit on Free | Not confirmed. Sources in this repo disagree: `@netlify/functions` 7.0.0 exports `SYNCHRONOUS_FUNCTION_TIMEOUT = 30` (seconds) and says "default timeout", and `BACKGROUND_FUNCTION_TIMEOUT = 900` (`node_modules/@netlify/functions/dist/main.d.ts`); our skill and older notes say 10 s default, 26 s maximum. The package constant is a library default, not a statement of what the Free plan allows, and the toml schema in `@netlify/config` has no timeout key to read. | **[verify]** https://docs.netlify.com/build/functions/overview/ (limits section) |
| (b) Streaming response limit | Not confirmed. From memory a streamed response still ends at the function's execution limit (same clock as (a)); nothing in the installed packages says otherwise (`stream()` and `StreamingResponse` types carry no limit). Treat it as the same limit. | **[verify]** https://docs.netlify.com/build/functions/get-started/ (streaming) |
| Default for `FUNCTION_TIME_LIMIT_MS` | **Decided: 26000** (Rowan, N4). My earlier suggestion was 9000 (ms) for the whole request, chat and Approve alike, and upstream calls abort at that value minus 1000 ms (about 8 s, matching `AbortSignal.timeout(8000)`). This is under the lowest candidate limit (10 s) with a 1 s margin for cold start and response flush. With 26000 a too-high value fails gracefully (the front end shows `upstream_timeout`; Approve reconciles) while a too-low one cripples chat. After the first deploy the owner reads the Free-plan number, sets `FUNCTION_TIME_LIMIT_MS` and records it in `docs/decisions.md`; change it only after the number is read on the URLs above and recorded in `docs/decisions.md`. Long work stays on the step loop (ADR-002). | derived; confirm with the rows above |

**Origin check in production uses the fixed `SITE_URL` only (Rowan decision, docs/13 section 2.5).** The owner sets `SITE_URL` in the Netlify UI to the primary site URL (the custom domain if it is primary, else `https://<site>.netlify.app`). In production the Origin check for POST requests compares the request `Origin` with that one value, never with `URL`, `DEPLOY_URL` or `DEPLOY_PRIME_URL`. Consequence (R4 finding 13): a request from any other host that serves the same site (for example the `.netlify.app` address after a custom domain is made primary) gets **403** on POSTs, and an unset `SITE_URL` in production gives 503 `config_error`. Sign in, chat and Approve must be used on the primary URL only. If a second domain is ever needed, add it deliberately (new ADR and `security-expert` sign-off); do not loosen the check.
