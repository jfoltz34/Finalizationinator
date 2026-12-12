# 10 — Testing and accessibility

## 1. Test layers
| Layer | Tool | What |
|-------|------|------|
| Unit | Vitest | Rule-pack evaluation (product × country → required documents), allow-list/path normalization (including evil paths `../`, `%2e%2e/`, `.github/workflows/x.yml`, `public/sw.js`), Supabase JWT verification (ES256/RS256 allow-list, iss, aud, exp; alg `none`/HS256 rejected), role read from `profiles` never from claims, aal2 check, contentHash canonicalization, model-alias map, `.claude/agents` parser |
| Schema | Ajv | Every `data/rules/*.json` validates; every agent file has name/model; run in CI and in the approve function |
| Function | Vitest against the local mocks (§3) | Each `/api/*` handler: Bearer token required (401), role/AAL (403), Origin check, rate limit, upstream timeout → 502, openFDA 404 → empty list, DataWeb 503 → "token expired" message |
| Contract | Recorded fixtures | Saved real responses from eCFR, openFDA, HTS, DataWeb; a weekly scheduled job re-runs one live request per API and alerts on shape changes |
| Claude | `tests/mocks/anthropic-mock.mjs` (SSE) in CI; small live **eval set** run manually | Tool-loop handling (tool_use → tool_result, pause_turn, max_tokens, refusal), streaming parser; evals: "does the EU agent cite Reg. 2022/63 for E171?" |
| GitHub | `tests/mocks/github-mock.mjs` in CI; live tests only against a **separate sandbox repo** with its own token | Fast-forward success, 422 conflict → stale, deny-listed path rejected at approve time |
| E2E | Playwright (`--trace off` by default) on `netlify dev` + the mocks, and on Deploy Previews | Sign-in (password and Google PKCE), MFA, list agents, chat streams, start job → poll → proposal → approve (sandbox repo), offline mode shows cached regulations |
| Devices | Playwright device emulation (iPhone, Pixel) + **real devices** | Install flow on Android Chrome (`beforeinstallprompt`), iOS Add to Home Screen, standalone display, update banner |
| PWA | Chrome DevTools → Application (Manifest, Service Workers), manual checklist | Lighthouse ≥ 12 **dropped the PWA category**, so check installability manually or with a small Playwright script that reads the manifest and SW registration |
| Security | `npm audit`, secret scanning (Netlify + GitHub), the bundle scan (§5) | Auth/RLS/role/AAL matrix (§4) |
| Performance | Lighthouse (performance, a11y, best practices) in CI on the Deploy Preview URL | |

CI: GitHub Actions runs lint, unit, schema, function and e2e tests (against `netlify dev` plus the three mocks) on every PR. CI never calls the real Supabase project, Anthropic or GitHub. Netlify Deploy Previews give a URL for manual QA. Keep `main` green; the approve endpoint can refuse to commit if the last CI run on `main` failed (optional).

## 2. Accessibility target: WCAG 2.2 AA
- **Automated:** `@axe-core/playwright` on every page in E2E (zero serious/critical violations). It catches about a third of issues, so manual checks are also needed.
- **Manual:** VoiceOver (iOS Safari + installed PWA), TalkBack (Android Chrome), keyboard-only on desktop, 200 % zoom / 320 px reflow, Windows High Contrast / forced colours.
- **Specific to this app:**
  - Chat log: `role="log"` + `aria-live="polite"`. **Don't announce every token.** Buffer streamed text and update the live region per sentence or on completion; give a "Stop" button with a clear label.
  - Job progress: `role="status"` with step text ("Step 3 of ~8: reading 21 CFR 111"), not a spinner alone.
  - Proposal diff: real text (not images), added/removed lines marked with `+`/`−` symbols and visually hidden "added"/"removed" labels, **not colour alone** (1.4.1); horizontally scrollable code region is focusable (`tabindex="0"`) with a label.
  - Approve dialog: native `<dialog>` with `showModal()`, focus moves into it, Escape cancels, focus returns to the Approve button; the dialog text names the repository, branch and file count.
  - Auth forms: see §6.
  - Target size ≥ 24 × 24 CSS px (2.5.8); aim for 44 × 44 on touch.
  - Focus not obscured by sticky headers or the iOS install banner (2.4.11).
  - Respect `prefers-reduced-motion` and `prefers-color-scheme`; contrast ≥ 4.5:1 text, 3:1 UI components.
  - `lang` attribute on the page and on any foreign-language label preview blocks (`lang="ja"`, `lang="zh-Hans"`, `lang="ko"`, `lang="de"` …) so screen readers switch voices.
  - Generated document packs (PDF/DOCX): tagged PDF with headings, table headers, document language and title set.
- **Offline/install UI:** the iOS "Add to Home Screen" help card must be dismissible and not trap focus.

## 3. Local mocks and harness (no real Supabase, Anthropic or GitHub)
All mocks bind to `127.0.0.1`, hold only dummy values and are test-only (never imported by `src/`, `netlify/` or the build).

| Mock | File | Port | Covers |
|------|------|------|--------|
| Supabase | `tests/mocks/supabase-mock.mjs` | 54321 | Auth: JWKS (ES256 key pair generated at start), signup, `token?grant_type=password\|refresh_token\|pkce`, logout, recover, `user` GET/PUT, `authorize?provider=google` (302 with `?code=`, PKCE checked), MFA TOTP enrol/challenge/verify (aal2 token). REST: `profiles` honouring the caller's JWT (own row only; POST/PATCH/DELETE 401 anon, 403 authenticated) |
| Anthropic | `tests/mocks/anthropic-mock.mjs` | 54322 | `/v1/messages` SSE, scripted replies, `tool_use` of `propose_changes`, records model, `system` and `cache_control`, simulated cache accounting |
| GitHub | `tests/mocks/github-mock.mjs` | 54323 | Git Database API (ref, commits, trees, blobs, ref PATCH `force:false`, 422 on non-fast-forward, 401 bad token) and contents GET; records commits |

Commands:
```bash
node tests/mocks/start-all.mjs            # all three (or run each *-mock.mjs alone)
node --test tests/mocks/smoke.mjs         # proves the mocks with supabase-js 2.120.0 (password, PKCE, MFA), SSE, one GitHub commit
npx vitest run                            # tests/{auth,chat,console}/**; globalSetup starts the mocks if the ports are free
npx playwright test --trace off           # tests/e2e; starts the mocks and `netlify dev` on 8888 (override with PW_APP_COMMAND)
```
Test-only environment (`tests/setup/env.test.mjs`, baseline L-7): `SUPABASE_URL` and `VITE_SUPABASE_URL=http://127.0.0.1:54321`, `SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_TEST_ONLY`, `ANTHROPIC_BASE_URL=http://127.0.0.1:54322`, `ANTHROPIC_API_KEY=test-anthropic-key`, `GITHUB_API_URL=http://127.0.0.1:54323`, `GITHUB_TOKEN=test-github-token`, `GITHUB_REPO=test-owner/test-repo`, `CONTEXT=dev`, `ALLOW_TEST_APPROVE=1`, `REQUIRE_AAL2=true`.

Test users: `user@test.local` (role `user`) and `admin@test.local` (`super_admin`, TOTP enrolled; sign-in gives aal1, MFA verify gives aal2). Dummy password and TOTP secret and the token/TOTP helpers are in `tests/mocks/tokens.mjs`.
Token minting: in-process `mock.mint({ kind, user, aal })`, or across processes `mintToken()` from `tests/setup/mint.mjs` (POST `/__test/mint`). Kinds: `valid`, `expired`, `wrong-iss`, `wrong-aud`, `none`, `hs256`, `tampered`, `unknown-kid`.
Control endpoints (test-only): Supabase `/__test/{mint,state,reset,set-role,confirm,jwks-mode,force}`; Anthropic `/__test/{script,requests,reset}`; GitHub `/__test/{state,commits,reset,push-other,rate-limit}`. `jwks-mode` = `empty` or `error` exercises the `getUser` fallback (L-11). Anthropic trigger words in the last user text: `PROPOSE_CHANGES`, `PROPOSE_DENIED` (netlify.toml), `INJECTED_TOOL` (.github/workflows), `READ_REPO`, `ERROR_529`.
Limits of the mocks: they emulate the documented behaviour, not Supabase itself. Run the manual owner checklist (docs/11) against the real project before launch **[verify]**.

## 4. Auth, RLS, role and AAL test matrix
Keyed to the abuse cases in [07](07-agent-console-security.md) (control IDs `SEC-AUTH-nn` once that file lands **[verify mapping]**). Every gated endpoint is hit with each row; expected status is the same for all of `/api/me`, `/api/agents*`, `/api/jobs*`, `/api/proposals*`, `/api/audit` unless noted.

| Case | Setup (mock) | Expected |
|------|--------------|----------|
| No token / malformed `Authorization` | none | 401 |
| Expired token | `kind: expired` | 401 |
| Wrong `iss` / wrong `aud` | `kind: wrong-iss` / `wrong-aud` | 401 |
| Alg `none` | `kind: none` | 401 |
| HS256 signed with a guessed secret (alg confusion) | `kind: hs256` | 401 |
| Tampered payload (signature kept) | `kind: tampered` | 401 |
| Unknown `kid` | `kind: unknown-kid` | 401 (after one JWKS refresh) |
| JWKS empty or 500 | `/__test/jwks-mode` | `auto` falls back to `getUser`; `jwks` mode fails closed (401/503, never allow) |
| Logged-out session still holding a token | `signOut` then reuse | `getUser` path 401; Approve always calls `getUser` |
| `user` role on a console endpoint | `user@test.local` | 403 |
| `super_admin` at aal1 | admin password sign-in only | 403 |
| `super_admin` at aal2 | admin + TOTP | 200 |
| `REQUIRE_AAL2=false` | env | 200 at aal1 **and** an audit warning on every console request |
| Demoted admin | `/__test/set-role` to `user` after sign-in | next request 403 (role read live, not from the token) |
| Role claim spoof | `app_metadata`/`user_metadata`/signup `data` say `super_admin` | ignored; role stays `user` |
| REST: PATCH/POST/DELETE `profiles` with own token | any user | 403 (anon 401); role unchanged |
| REST: read another user's row | `user` reads admin's id | `[]` |
| Open redirect | `authorize?redirect_to=https://evil.example` | falls back to the Site URL |
| PKCE code replay / wrong verifier | reuse code; wrong `code_verifier` | error, no session |
| Enumeration | sign-in unknown vs wrong password; recover unknown email; sign-up existing email | identical UI message and response shape |
| Origin / content type on POST | foreign, missing, `text/plain` | 403 |
| Approve re-check | demote or log out between propose and click; aal1 token; wrong `contentHash`; stale base | 403 / 403 / rejected / stale; no GitHub write |
| Deny-listed or traversal path | `PROPOSE_DENIED`, `INJECTED_TOOL`, `../x`, `%2e%2e/x`, `public/sw.js`, symlink mode | rejected at proposal **and** approve |
| Test overrides in production | `CONTEXT=production` with `ANTHROPIC_BASE_URL`/`GITHUB_API_URL`/`ALLOW_TEST_APPROVE` set | overrides ignored, Approve refuses `ALLOW_TEST_APPROVE` |
| Rate limits | 5 failed sign-ins (Supabase side, manual **[verify]**); flood chat/jobs/approve | 429 with `Retry-After`, keyed per user id (per IP unauthenticated) |
| Error bodies | any 4xx/5xx | no stack, no env names, no token echo |

## 5. Bundle and secret scan
After `npm run build`, scan `dist/` (and `netlify/functions/_generated/` is not served) and fail CI on any hit:
- strings `sb_secret_`, `service_role`, `SUPABASE_SECRET`, `SERVICE_ROLE`, `JWT_SECRET`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `ghp_`, `github_pat_`, `sk-ant-`;
- anything JWT-shaped (`eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.`), which would be a leaked key or token;
- the real publishable key value and any value of a Functions-scope env var (compare against the build environment, never print the value);
- the Supabase origin appears only where expected (`dist/_headers` CSP `connect-src`, the client bundle). The dummy `sb_publishable_TEST_ONLY` is allowed only in test builds.
Also: no `tests/mocks` import from `src/` or `netlify/`, and `dist/_headers` has exactly one CSP.

## 6. Accessibility of the auth forms (`/auth/?mode=signin|signup|forgot|reset|callback|mfa`)
Run axe (zero serious/critical) on every mode and on these states: field error shown, confirmation-sent notice, MFA enrol (QR and secret), MFA code error, callback in progress.
- Every input has a visible `label`; `autocomplete` set (`email`, `current-password`, `new-password`, `one-time-code`); password managers and paste work (3.3.8); no CAPTCHA that is a cognitive test.
- Errors in `role="alert"` or linked via `aria-describedby`, generic wording, never colour alone; focus moves to the first error or the status message.
- The QR code has a text alternative and the manual secret is real, selectable text (3.3.8, 1.1.1); TOTP field is 6 digits with a visible label, not placeholder-only.
- Show/hide password is a real button with state; target size at least 24 px (44 px on touch); focus not hidden by the sticky header (2.4.11).
- Google button: accessible name "Continue with Google", not an image alone.
- Keyboard: tab order matches reading order, Enter submits, no trap; reflow at 320 px and 200 % zoom; reduced motion and forced colours.
- Callback and loading states use `role="status"`; the page `title` and `h1` change per mode.
