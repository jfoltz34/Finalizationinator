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
- `npm run build` = `build:agents` -> `vite build` -> `node scripts/write-headers.mjs`.
  - `build:agents` runs `scripts/build-agents.mjs` if the file exists. If it is missing it is skipped locally with a warning and **fails the build on Netlify** (`NETLIFY` is set), so a deploy can never ship without `agents.json`.
  - `write-headers` takes the Supabase origin from `VITE_SUPABASE_URL` (process env first, then Vite's `.env*` files). It fails the build if the value is missing, is not http(s), or is `http` on a host other than localhost. Mocks therefore work locally and production gets the project URL.
- `netlify.toml` holds: build command, `publish = "dist"`, functions dir and `node_bundler = "esbuild"`, `NODE_VERSION`, `SECRETS_SCAN_OMIT_KEYS` (names only), and the non-CSP headers (`X-Content-Type-Options`, `Referrer-Policy: same-origin`, `Permissions-Policy`), `/sw.js` `Cache-Control: no-cache`, and the manifest MIME type. **No CSP and no secrets in it.** The CSP lives only in `dist/_headers`, so there is one policy, not two (header precedence between rules is **[verify]**).
- Functions route themselves with `config.path` (no `/api/*` redirect). Files read at runtime (anything not imported) must be listed in `[functions] included_files`; `agents.json` is imported statically, so none are needed today.

CSP written by `write-headers.mjs` (`<origin>` = Supabase origin):
```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self';
connect-src 'self' <origin>; manifest-src 'self'; worker-src 'self'; object-src 'none';
frame-ancestors 'none'; base-uri 'none'; form-action 'self'
```
Consequences for the front end: no inline `<script>`, no `style="..."` attributes or inline `<style>` blocks (use classes and CSS files), no third-party hosts. Remote images such as a Google avatar are blocked by `img-src`; the UI must show initials instead. Loosening any directive needs `security-expert` sign-off. Hashed files in `/assets/*` get `Cache-Control: immutable`.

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
| `npm run mocks` | Supabase (54321), Anthropic (54322), GitHub (54323) mocks from `tests/mocks/start-all.mjs` |
| `npm test` | Vitest (`vitest run`) |
| `npm run test:e2e` | Playwright against 8888 |

Local environment: `ENV_FILE=<dotenv file> npm start` loads a file (already-set variables win; values are never printed). Test mode: put the test block of `.env.example` in an untracked `.env.test`, build with `VITE_SUPABASE_URL=http://localhost:54321 npm run build` (the CSP then allows the mock origin) and run `ENV_FILE=.env.test npm start` with `npm run mocks` in another terminal.
The runner binds to 127.0.0.1, refuses to start when `CONTEXT=production`, and is never run by Netlify. Relative imports inside functions need explicit extensions (`./_lib/auth.mts`) because Node strips types itself (Node >= 22.18). A fresh `npm run build` is needed after front-end changes; function edits need a runner restart.
`netlify dev` still works on an unrestricted machine: `npx netlify-cli dev` (not a dependency of this repo, to keep installs small).

## 8. Limits that shape the design [verify all]
| Kind | Value | Status |
|------|-------|--------|
| Synchronous function | 10 s default / 26 s max (old docs); 30 s (package constant) | **[verify]** keep steps under 10 s |
| Background functions (15 min) | availability on Free unknown | **[verify]**; the step loop is the default (ADR-002) |
| Payload | ~6 MB sync | **[verify]** |
| Scheduled functions | Free availability, interval | **[verify]** |
| Declarative rate-limit rules | Free availability | **[verify]**; Blobs counters are primary |
