# 13 — App contract: pages, API routes, shapes, auth helpers, env vars

**This file is the single source of truth** for the interfaces between the front end, the Netlify Functions and the tests. Tasks B2, B3, B4, B5, C1, C2 and C5 build against it; D5 checks the code against it. If the code needs a different shape, change this file first (owner: `software-architect`) and tell the other builders. Do not fork it.

It is aligned with the security spec [07](07-agent-console-security.md): where a row below implements a control, the control ID (`SEC-…`) is named. **If this file and docs/07 disagree on a security rule, docs/07 wins**; tell `software-architect` so this file is fixed.

Binding decisions behind it: [ADR-001](decisions.md) (Approve = one fast-forward commit to `main`), [ADR-002](decisions.md) (Netlify Free, step loop), [ADR-003](decisions.md) (fine-grained PAT), [ADR-004](decisions.md) (Supabase Auth), [ADR-005](decisions.md) (roles, RLS, super_admin + aal2 console, step-up at Approve), [ADR-006](decisions.md) (publishable key only), lead decisions D1–D27 ([decisions.md](decisions.md)). Step loop: [08](08-long-running-agent-jobs.md). Commits: [09](09-github-commits.md). Auth flows and owner setup: `docs/11-supabase-auth.md`.

**Version 2 (2026-12-12).** Changes from version 1, all to match docs/07 and the lead's decisions:
- Error codes: `unauthorized` (was `unauthenticated`); new `step_up_required`, `410 expired`, `428 confirm_required`, `approve_disabled_in_context` (was `forbidden_context`), `not_pending`, `invalid`, `config_error`.
- R1 fixes (2026-12-12, Quinn's review): Approve re-reads the proposal under the commit lock (§4.9 step 8); test Approve needs a loopback `GITHUB_API_URL` (step 5); `http://localhost:8888` is an allowed origin only when `CONTEXT === "dev"` (§2.5); full red-flag code list (§4.8); §2.5 production origin from `SITE_URL`; `FUNCTION_TIME_LIMIT_MS` and `SITE_URL` in §8; break-glass audit failure → 503 `audit_unavailable`; §5 aligned with B2's code (own JWKS cache + `createLocalJWKSet`, `HttpError` without parameter properties, `setAuditSink`, `config.mts` exports, `is_anonymous` → 401); `next` may be `/agents/?agent=<name>` (§1.2); password minimum 12 (§1.2); any non-200 profiles read → `503 auth_unavailable` (§5).
- E1 as-built update (2026-12-12, after the D2–D8 reviews): §2.1 `/api/health` exempt from `X-Request-Id`; §2.4 `422 diff_truncated` (D27); §2.6 `authfail` counts only bad-token 401s (D25) and the meaning of the global job cap; §4.6 the request-deadline model (D20) and lock-then-re-check; §4.9 step 6 refuses truncated diffs before the lease, step 9 reconciliation (422 with `main` unmoved, PATCH timeout → `recovered`); §4.11 D24 trailer rule, DENY now includes `src/app/**` and `src/pages/home/**` (docs/07 §4.1); §6 lock values `{until, owner}`; §6.1 token budget; §8 `SITE_URL` test value.
- W5 code alignment (2026-12-12, agent-console-engineer cbddf05): §4.4/§4.7 failed tool events carry `error`; §4.5 jobs-create order with idempotency re-pointing; §4.8 `truncated`; §4.9 `diff_truncated` also for a missing diff entry, trailer-based recovery, post-timeout re-read skipped below 200 ms; §4.11 DENY also blocks reads; §6 lock release by conditional overwrite.
- W7 race fix (2026-12-12, QA D1 run 2, security-approved 95cfd34): in-process try-lock in job-step (§4.6) and Approve (§4.9 step 6); `acquireLock` reads the key back and owns the lock only if it holds its own `owner` (§6).
- `contentHash` is `"sha256:<hex>"` over `{path, mode, content}` (SEC-PATH-04).
- `/api/me` and `/api/health` bodies are narrower.
- Blobs keys use the `${ctx}:` prefix (SEC-CTX-01); audit event names come from SEC-AUD-02.
- Approve follows the docs/07 §9 order and requires step-up TOTP (D8).

Words in `code` are exact names.

---

## 1. Page map

Vite 8 multi-page app, vanilla JS ES modules, output `dist/`. Shared code in `src/app/`, per-page code in `src/pages/<page>/`, design tokens in `src/styles/tokens/{ios,android}.css`. Platform detection sets `<html data-platform="ios|android|other">`.

| URL | Entry HTML | Page code | Who can see it (UX guard only; the API is the real gate) | API calls |
|---|---|---|---|---|
| `/` | `index.html` | `src/pages/home/` | everyone | `GET /api/me` if signed in (header state, super_admin shortcuts) |
| `/auth/` | `auth/index.html` | `src/pages/auth/` | everyone | none (talks to Supabase through supabase-js) |
| `/agents/` | `agents/index.html` | `src/pages/agents/` | page loads for everyone; data only for super_admin + aal2 | `/api/me` first, then the console routes |
| `/how-it-works/` | `how-it-works/index.html` | `src/pages/how-it-works/` | everyone | none |
| `/resources/` | `resources/index.html` | `src/pages/resources/` | everyone | none (imports `src/data/resources.json` at build) |
| `/guide/` | `guide/index.html` | `src/pages/guide/` | everyone | none |

### 1.1 Header and footer (every page, from `src/app/`)
- **Header nav**, in this order: Home (`/`), Agents (`/agents/`), How it works (`/how-it-works/`), Resources (`/resources/`), Guide (`/guide/`). The current page's link has `aria-current="page"`.
- **Account area:** signed out → "Sign in" link to `/auth/?mode=signin&next=<current page path>`. Signed in → the user's email from the supabase-js session (set with `textContent`) and a "Sign out" button (`supabase.auth.signOut()`, clear `sessionStorage`, go to `/`; SEC-AUTH-14).
- **Footer:** the same five links, the line "Regulatory content is research, not legal advice.", and a link to the GitHub repo.
- The Agents link is shown to everyone. A non-super_admin who opens `/agents/` sees "This page is for super_admin", and no console data is fetched.

### 1.2 `/auth/` modes (`?mode=`; SEC-AUTH-11)
| `mode` | Purpose | supabase-js calls | Next |
|---|---|---|---|
| `signin` (default) | email + password; "Continue with Google" | `signInWithPassword`; `signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + "/auth/?mode=callback" } })` | `next` (or `/`); if `mfa.getAuthenticatorAssuranceLevel()` says `nextLevel: "aal2"` and `currentLevel: "aal1"` → `mfa` |
| `signup` | create account | `signUp({ email, password, options: { emailRedirectTo: location.origin + "/auth/?mode=callback" } })` | message "If that address can be used, we've sent an email." |
| `forgot` | request a reset email | `resetPasswordForEmail(email, { redirectTo: location.origin + "/auth/?mode=reset" })` | the same message |
| `reset` | set a new password (from the email link) | `exchangeCodeForSession(code)` when `?code=` is present, then `updateUser({ password })` | `/auth/?mode=signin` |
| `callback` | finish Google sign-in or email confirmation | `exchangeCodeForSession(code)`, then `history.replaceState` to drop `code` from the URL | `next` (or `/`) |
| `mfa` | enrol TOTP (QR + secret) or verify | `mfa.listFactors`, `mfa.enroll({ factorType: "totp" })`, `mfa.challenge`, `mfa.verify`, `mfa.getAuthenticatorAssuranceLevel` | `next` (or `/agents/`) |

- Client: `createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { flowType: "pkce" } })` in `src/app/supabase.js`. Sessions persist in `localStorage` (supabase-js default).
- **`next`** is honoured only if it exactly equals one of `/`, `/agents/`, `/how-it-works/`, `/resources/`, `/guide/`, **or** has the form `/agents/?agent=<name>` where `<name>` matches `^[a-z0-9]+(-[a-z0-9]+)*$` and nothing else follows (no other query parameter, no `#`, no extra path; orchestrator decision 2026-12-12, SEC-AUTH-11). Check the whole string with one anchored pattern, `^/agents/\?agent=[a-z0-9]+(-[a-z0-9]+)*$`; don't parse and rebuild it. Anything else becomes `/`. `redirectTo`/`emailRedirectTo` are always `location.origin` plus a fixed path, never built from a parameter.
- Sign-in failure text, used verbatim by the front end for every sign-in failure: "Email or password is incorrect." Sign-up and reset text: "If that address can be used, we've sent an email." (no account enumeration). `error`/`error_description` from a redirect are shown with `textContent`, ≤ 200 chars.
- Redirect URLs the owner allows in Supabase: exactly `https://<site>/auth/?mode=callback` and `https://<site>/auth/?mode=reset`, plus exactly `http://localhost:8888/auth/?mode=callback` and `http://localhost:8888/auth/?mode=reset` for dev. No `/**` wildcard anywhere (D6, D19, SEC-AUTH-12).
- Other dashboard settings this contract relies on (SEC-AUTH-12, owner-only, docs/11): **minimum password length 12** (SEC-D4 / D11); leaked-password protection off (Pro only, D11); email confirmation on; MFA TOTP on; anonymous sign-ins off. The browser may hint the minimum (`minlength="12"`), but Supabase enforces it.

### 1.3 `src/app/api.js` (browser → Functions)
`api(path, { method = "GET", body, signal })`:
1. Gets the access token from `supabase.auth.getSession()` and sends `Authorization: Bearer <access_token>`. Always sends `Accept: application/json`; for POST it also sends `Content-Type: application/json` and `JSON.stringify(body)`. Same-origin paths under `/api/` only.
2. `401` → `supabase.auth.refreshSession()` once, then retry once. Still `401` → go to `/auth/?mode=signin&next=<current page path>`.
3. `403 mfa_required` → go to `/auth/?mode=mfa&next=<current page path>`. `403 step_up_required` is returned to the caller (the Approve dialog handles it, §4.9). Any other `403` → "You're not allowed to do this." (no redirect).
4. `429` → "Too many requests. Try again in N seconds." (N from `Retry-After`).
5. Any other non-2xx → a generic message plus the `requestId` from the body.
6. Never caches responses; never logs tokens.

---

## 2. Conventions for every `/api/*` route

### 2.1 Transport
- Same origin. Each route is one file in `netlify/functions/*.mts` with `export const config = { path: "/api/..." }`. Shared code lives in `netlify/functions/_lib/`.
- Request bodies are JSON (UTF-8). Every response, including errors and SSE, carries `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Type` and `X-Request-Id: <requestId>` (SEC-HDR-03). No `Access-Control-Allow-*` header, ever (SEC-WEB-03).
- `requestId` = Netlify's `context.requestId`, or `crypto.randomUUID()` when that is missing (local runner).
- Exception: `GET /api/health` (public, no auth, no Blobs) sends only `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and its JSON `Content-Type`; it has no `X-Request-Id` (D5 review). Every other route, error and SSE response carries all four headers.

### 2.2 Auth levels
| Level | Meaning | Helper calls (§5) |
|---|---|---|
| `public` | no token | none (`GET /api/health` only) |
| `user` | any signed-in user with a profile row, any AAL | `requireUser(req)` → `requireRole(user, ["user", "super_admin"])` |
| `console` | `super_admin` + `aal2`; break-glass allowed and audited | `requireConsole(req)` |
| `approve` | `super_admin` + `aal2`, no break-glass, a getUser call, and step-up TOTP ≤ 10 min old | `requireUser(req, { forceGetUser: true })` → `requireRole(user, ["super_admin"], { aal: "aal2", strictAal: true })` → `requireStepUp(user)` |

### 2.3 Order of checks in every handler
1. Method → `405 method_not_allowed` with an `Allow` header.
2. For POST (SEC-WEB-02): `Content-Type` starts with `application/json` (else `415 unsupported_media_type`); `Sec-Fetch-Site` absent or `same-origin`, and `Origin` present, not `null` and equal to the expected origin (§2.5), else `403 forbidden_origin`.
3. Config check (SEC-ENV-02..05): bad or forbidden config → `503 config_error`.
4. Per-IP `authfail` limit already exceeded → `429` (before any token work; SEC-RL-01).
5. Auth (§2.2): `401` / `403`.
6. Per-user rate limit (§2.6) → `429`.
7. Body: over the route's byte cap → `413 payload_too_large`; not JSON → `400 invalid_json`; fails the route's schema → `400 invalid_request`. A path parameter that doesn't match its pattern → the route's `404`.
8. Route work.

### 2.4 Error body and codes
Every non-2xx JSON response is:
```json
{ "error": "<code>", "requestId": "<requestId>" }
```
- `error` is a code from the table, never free text. Never a `message`, stack trace, upstream body, env value or token (SEC-ENV-06).
- The only extra fields allowed: `currentStep` (integer, with `step_mismatch`) and `path` (the first rejected repo path, truncated to 80 chars, with `invalid`).
- `429` and the retryable `409`/`502`/`503`/`504` responses send `Retry-After: <seconds>`.
- Implemented once: `toResponse(err, requestId)` in `_lib/auth.mts` (§5).

| Status | `error` | When | Control |
|---|---|---|---|
| 400 | `invalid_json` | body isn't JSON | — |
| 400 | `invalid_request` | body or query fails the route's schema | — |
| 401 | `unauthorized` | no/malformed Bearer, bad signature, wrong `iss`/`aud`/`role` claim, expired, or getUser rejects | SEC-AUTH-01..06 |
| 403 | `forbidden_origin` | POST `Origin`/`Sec-Fetch-Site` check fails | SEC-WEB-02 |
| 403 | `forbidden_role` | role not allowed, **or** the profile read returns 0 rows, 2+ rows or an unknown role | SEC-AUTH-06, -07 |
| 403 | `mfa_required` | role OK, `aal` ≠ `aal2` | SEC-AUTH-08 |
| 403 | `step_up_required` | Approve without a `totp` `amr` entry ≤ 10 min old | SEC-APPR-04 |
| 403 | `approve_disabled_in_context` | Approve outside production without the test switch | SEC-CTX-02 |
| 404 | `not_found` | unknown `/api/*` route | — |
| 404 | `agent_not_found` | `:name` not in `agents.json` or fails its pattern | — |
| 404 | `job_not_found` | bad `job_` id or no record | — |
| 404 | `proposal_not_found` | bad `prp_` id or no record | — |
| 405 | `method_not_allowed` | wrong method | — |
| 409 | `step_mismatch` | `job.step !== expectStep` (body has `currentStep`) | — |
| 409 | `job_busy` | job lock held, or the job changed during the step | — |
| 409 | `job_finished` | job is `waiting_approval`, `done`, `failed` or `cancelled` | — |
| 409 | `not_pending` | approve/reject on a proposal that isn't `pending` (includes a parallel approve) | SEC-APPR-06 |
| 409 | `hash_mismatch` | body `contentHash` ≠ hash recomputed from storage | SEC-APPR-07 |
| 409 | `stale` | `main` moved and a touched file changed; proposal is now `stale` | SEC-APPR-09 |
| 409 | `commit_busy` | another approve holds `lock:commit` | SEC-APPR-08 |
| 410 | `expired` | proposal older than 24 h | SEC-APPR-06 |
| 413 | `payload_too_large` | body over the route's cap | — |
| 415 | `unsupported_media_type` | POST not `application/json` | SEC-WEB-02 |
| 422 | `invalid` | stored proposal fails `checkProposal` at approve time (path or limits; body may have `path`) | SEC-APPR-07, SEC-PATH-01..03 |
| 422 | `diff_truncated` | a file's diff was truncated (> 200 KB), so the human could not see the whole change; Approve is refused before the lease, with no `approve_attempt` audit (D27) | SEC-APPR-06 (D2-2) |
| 428 | `confirm_required` | red flags present and the body lacks `"confirmRedFlags": true` | SEC-APPR-07 |
| 429 | `rate_limited` | a limit in §2.6 | SEC-RL-01, -02 |
| 500 | `internal` | anything unexpected | — |
| 502 | `upstream_error` | Claude, GitHub or Supabase answered with an error | — |
| 502 | `github_auth_failed` | GitHub answered 401 (UI: "GitHub token expired or invalid; ask the owner to rotate it") | SEC-GH-03 |
| 503 | `config_error` | missing required env, invalid `SUPABASE_JWT_VERIFY`, production `SUPABASE_URL` not the pinned host, a forbidden env name set, non-loopback override outside production | SEC-AUTH-05, SEC-ENV-03..05 |
| 503 | `auth_unavailable` | JWKS (incl. empty JWKS in `jwks` mode), getUser failed or timed out, or the profiles read returned any non-`200` status (including `401`), a network error or a timeout (fail closed, §5) | SEC-AUTH-05, -06 |
| 503 | `audit_unavailable` | the `approve_attempt` audit write failed (no commit), or the `aal2_break_glass` audit write failed in `requireConsole` (no console access) | SEC-AUD-03 |
| 504 | `upstream_timeout` | an upstream `AbortSignal.timeout` fired | — |

### 2.5 Expected origin (SEC-WEB-02)
- Production: the origin of `SITE_URL`, a fixed production origin the owner sets in Netlify (D21; `URL` may be build-time only **[verify]**). `SITE_URL` missing or unparsable in production → `503 config_error` on every POST.
- Other contexts: the origin of `DEPLOY_PRIME_URL`, falling back to `URL` **[verify Netlify var semantics]**. Never the `Host` header.
- `http://localhost:8888` is accepted **only when `CONTEXT === "dev"`** (R1). It is never accepted in `production`, `deploy-preview` or `branch-deploy`, even if `URL` or `DEPLOY_PRIME_URL` says so.
- Local runs set `CONTEXT=dev` and `URL=http://localhost:8888` (the browser origin; the mocks behind it listen on `127.0.0.1`, §8).
- Compare the full origin string (scheme, host, port).

### 2.6 Rate limits (SEC-RL; Blobs fixed windows)
Key `${ctx}:rl:<kind>:<subject>:<windowStart>` in store `ratelimit`. Subject = user id (JWT `sub`), or `context.ip` for `authfail` **[verify]**; a request with no IP counts in one shared `noip` bucket (D25).

| Kind | Routes | Limit (start values) |
|---|---|---|
| `authfail` | per IP: only `401`s for a bad token (shape, `alg`, unknown `kid`, bad signature, wrong claims, getUser rejects). An **expired** token is not counted: `exp` is checked before any network call, and every signed-in tab sends one when its session lapses (D25) | 30 / 10 min |
| `read` | `GET /api/me`, `/api/agents`, `/api/jobs/:id`, `/api/proposals/:id`, `/api/audit` | 300 / hour per user |
| `chat` | `POST /api/agents/:name/chat` | 30 / hour per user |
| `jobs` | `POST /api/agents/:name/jobs` | 10 / hour per user; at most **3** active jobs across all users. Active = `queued` or `running` **and** `updatedAt` within the last hour, so an abandoned job stops counting after an hour. Best effort: two creates can race past it. Checked before the `Idempotency-Key` is claimed |
| `step` | `POST /api/jobs/:id/step` | ≤ 20 steps and the token budget per job; 240 / hour per user as a flood guard |
| `approve` | `POST /api/proposals/:id/approve` | 10 / hour per user |
| `reject` | `POST /api/proposals/:id/reject` | 30 / hour per user |

The monthly Claude spend is capped in the Claude Console (D15, SEC-RL-03).

### 2.7 IDs and names
| Thing | Pattern |
|---|---|
| user id | JWT `sub`, UUID `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` |
| agent name | `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 64 chars |
| job id | `^job_[0-9A-HJKMNP-TV-Z]{26}$` (`job_` + ULID) |
| proposal id | `^prp_[0-9A-HJKMNP-TV-Z]{26}$` (`prp_` + ULID; a subset of docs/07's `^prp_[A-Za-z0-9_-]{8,64}$`) |
| git SHA | `^[0-9a-f]{40}$` |
| `contentHash` | `^sha256:[0-9a-f]{64}$` |
| timestamps | ISO 8601 UTC with milliseconds, e.g. `2026-12-12T15:04:05.000Z` |

---

## 3. Route list

| Method | Path | Function file | Auth | Owner |
|---|---|---|---|---|
| GET | `/api/health` | `health.mts` | public | netlify-engineer (A4) |
| GET | `/api/me` | `me.mts` | user | supabase-auth-engineer (B2) |
| GET | `/api/agents` | `agents-list.mts` | console | agent-console-engineer (B3) |
| POST | `/api/agents/:name/chat` | `agent-chat.mts` (streaming) | console | B3 |
| POST | `/api/agents/:name/jobs` | `jobs-create.mts` | console | C1 |
| POST | `/api/jobs/:id/step` | `job-step.mts` | console | C1 |
| GET | `/api/jobs/:id` | `job-get.mts` | console | C1 |
| GET | `/api/proposals/:id` | `proposal-get.mts` | console | C1 |
| POST | `/api/proposals/:id/approve` | `proposal-approve.mts` | approve | C1 |
| POST | `/api/proposals/:id/reject` | `proposal-reject.mts` | console | C1 |
| GET | `/api/audit` | `audit-list.mts` | console | C1 |

There is no `/api/auth/*` route (ADR-004). Unknown `/api/*` paths return `404 not_found`.

---

## 4. Routes in detail

### 4.1 `GET /api/health` (public; SEC-AUTH-07, ABUSE-40)
No auth, no rate limit, no Blobs or upstream call. Body exactly:
```json
{ "ok": true }
```
Nothing about config, versions, commit or env.

### 4.2 `GET /api/me` (user; SEC-AUTH-07)
Body exactly:
```json
{ "userId": "5d0c1c3e-8f1a-4b8e-9a51-1c2f3d4e5f60", "role": "super_admin", "aal": "aal1", "mfaRequired": true }
```
| Field | Meaning |
|---|---|
| `userId` | JWT `sub` |
| `role` | `"user"` or `"super_admin"`, a fresh `profiles` read. No profile row → `403 forbidden_role` (fail closed, SEC-AUTH-06) |
| `aal` | `"aal1"` or `"aal2"` from the verified token (missing = `aal1`) |
| `mfaRequired` | `role === "super_admin" && REQUIRE_AAL2 !== "false" && aal !== "aal2"` |

The UI derives console access as `role === "super_admin" && !mfaRequired`. The email shown in the header comes from the supabase-js session, not from this route.

### 4.3 `GET /api/agents` (console)
```json
{
  "agents": [
    {
      "name": "regulatory-affairs-specialist",
      "description": "Country rule packs and export document packs.",
      "model": "sonnet",
      "modelId": "claude-sonnet-5-5",
      "personality": "Precise; cites the article for every statement.",
      "color": "green",
      "skills": ["eu-supplement-law", "asia-supplement-regulators"],
      "knowledge": {
        "files": [
          { "path": "knowledge/regulatory-affairs-specialist/README.md", "bytes": 4120, "status": "included" },
          { "path": "knowledge/regulatory-affairs-specialist/docs/09-japan.md", "bytes": 18800, "status": "truncated" }
        ],
        "totalBytes": 204800,
        "capBytes": 204800,
        "truncated": true
      }
    }
  ]
}
```
- One item per `.claude/agents/*.md`, sorted by `name`. Built by `scripts/build-agents.mjs` into `netlify/functions/_generated/agents.json` (gitignored) and imported statically.
- `model` ∈ `opus | sonnet | haiku`; `modelId` from `_lib/models.mts` (`opus` → `claude-opus-5-5`, `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`). Any other value fails the build (SEC-AI-06).
- `personality` falls back to `description`; `color` is the front-matter value or `null`.
- `knowledge.files[].status`: `included` (whole file in the prompt) or `truncated` (cut at, or past, the 200 KB per-agent cap). Only text files are listed (L-3).
- **Never** returns the agent body, skill bodies or knowledge text.

### 4.4 `POST /api/agents/:name/chat` (console, streaming)
Request (cap 256 KB):
```json
{ "messages": [
    { "role": "user", "content": "Does the JP pack cover gelatin?" },
    { "role": "assistant", "content": "It doesn't yet." },
    { "role": "user", "content": "Draft the requirement." }
] }
```
- `messages`: 1–40 items, first and last `role: "user"`, `role` ∈ `user | assistant` only.
- `content` is a string of 1–20 000 chars, or an array from which the server keeps only `{ "type": "text", "text": string }` blocks; every other block (`tool_use`, `tool_result`, `image`, …) is **dropped** (SEC-AI-05, ABUSE-35). A message left empty is dropped.
- History lives in the browser's `sessionStorage` (SEC-WEB-06).

Response `200`, `Content-Type: text/event-stream; charset=utf-8`. Errors found before the stream starts are JSON errors (§2.4). After that, every message is an SSE event:
```
event: <type>
data: <one line of JSON>

```
| `event` | `data` | Notes |
|---|---|---|
| `text` | `{ "delta": "…" }` | append to the current assistant message |
| `tool_use` | `{ "name": "read_repo_file", "summary": "data/rules/jp.json", "ok": true }`; on failure `{ …, "ok": false, "error": "path_not_allowed" }` | sent after the server ran a tool; `summary` is server-made (a path, or `"3 files"`), never raw tool input. `error` (only when `ok` is `false`) is the first tool error code, matching `^[a-z_]{1,40}$`, otherwise `"internal"`; examples and the UI mapping are in [08](08-long-running-agent-jobs.md) |
| `proposal` | `{ "proposalId": "prp_…", "files": 2, "message": "rules(jp): add gelatin BSE requirement" }` | UI shows "Review proposal" → `GET /api/proposals/:id` |
| `error` | `{ "error": "upstream_error", "requestId": "…" }` | terminal; codes from §2.4 |
| `done` | `{ "stopReason": "end_turn", "usage": { "inputTokens": 0, "outputTokens": 0, "cacheReadInputTokens": 0, "cacheCreationInputTokens": 0 }, "requestId": "…" }` | terminal |

- Exactly one terminal event (`done` or `error`), then the stream closes. `stopReason` ∈ `end_turn | max_tokens | tool_limit | refusal`.
- Lines starting with `:` are keep-alive comments (`: ping`); clients ignore them.
- The Stop button aborts the fetch; the function passes `req.signal` to the upstream fetch.
- Server behaviour (informative; owner B3):
  - One Messages API stream per Claude call. The system prompt (agent body + skills + knowledge) is one text block with `cache_control: { type: "ephemeral" }`.
  - Tools are `read_repo_file` and `propose_changes` (§4.11) with `tool_choice: { type: "auto" }`; the current models reject forced tool choice.
  - At most **4 tool iterations** per request, then `stopReason: "tool_limit"`.
  - Inside one request, the assistant `content` (including `thinking` blocks) is passed back unchanged.
  - The browser never sees Claude's raw stream.
  - Audit `chat_start` (agent, model).

### 4.5 `POST /api/agents/:name/jobs` (console)
Header: optional `Idempotency-Key` (1–64 chars, `^[A-Za-z0-9_-]+$`). Request (cap 32 KB):
```json
{ "task": "Check the JP rule pack for gelatin and propose missing requirements." }
```
`task`: 1–8000 chars. Response `201` (new job), or `200` when the same user repeats the same `Idempotency-Key` within 24 h (the existing job is returned).

Server order after the console gate, agent and body checks: (1) **peek** the `Idempotency-Key` record: a live key whose job exists → `200` with that job; (2) the global active-job cap (§2.6) → `429 rate_limited`; (3) **claim** the key (`onlyIfNew`); (4) a key that points at a job that was never stored (a crashed or capped earlier request) is **re-pointed** to the new job with a CAS write (`onlyIfMatch`); losing that race → `409 job_busy` with `Retry-After: 2`; (5) store the job, audit `job_start`.
```json
{ "jobId": "job_01JF0000000000000000000000", "status": "queued", "step": 0 }
```

### 4.6 `POST /api/jobs/:id/step` (console)
Request (cap 1 KB): `{ "expectStep": 3 }`, or, to cancel without a Claude call, `{ "expectStep": 3, "cancel": true }`.
- `expectStep`: integer 0–20, the job's `step` as the client last saw it.
- Any super_admin may step any job; the job lock serialises them. Jobs are shared among super_admins, with no `createdBy` restriction (D26, an accepted risk in docs/07).
- Every step runs `requireConsole` again (token + fresh role + aal).

`200`:
```json
{
  "jobId": "job_01JF0000000000000000000000",
  "step": 4,
  "status": "running",
  "done": false,
  "events": [
    { "seq": 7, "type": "tool_use", "at": "2026-12-12T15:04:05.000Z", "tool": "read_repo_file", "text": "data/rules/jp.json", "ok": true },
    { "seq": 8, "type": "text", "at": "2026-12-12T15:04:06.000Z", "text": "The JP pack has no gelatin (BSE) requirement yet." }
  ],
  "budget": { "stepsLeft": 16, "tokensLeft": 151200 }
}
```
- `status` ∈ `running | waiting_approval | done | failed | cancelled`. `done` is `false` only when `status` is `running`. `waiting_approval` always carries `proposalId`.
- `events` holds only this step's events; `seq` continues the job's sequence.
- Hitting 20 steps or the token budget → `status: "failed"` with an event `{ "type": "error", "text": "budget_exhausted" }`.
- Errors: `step_mismatch` (with `currentStep`), `job_busy` (`Retry-After`), `job_finished`, plus the common ones.
- Client loop: call again at once while `running`. On `job_busy`, `429`, `502` or `504`, back off 1 s, 2 s, 4 s (max 3 tries). On `visibilitychange` → visible, `GET /api/jobs/:id` and resume.
- Server algorithm: [knowledge/software-architect/examples/03-step-endpoint-contract/CONTRACT.md](../knowledge/software-architect/examples/03-step-endpoint-contract/CONTRACT.md):
  1. optional pre-check (strong read: terminal → `job_finished`, wrong step → `step_mismatch`);
  2. take the **in-process try-lock** for `job:<id>` (refused at once → `409 job_busy`, `Retry-After: 2`), then the Blobs lock (`onlyIfNew`, value `{until, owner}`; an expired lock is taken over with `onlyIfMatch`; the write is **read back** and the lock is ours only if it holds our `owner`, §6);
  3. **under the lock, re-load the job (strong) and re-check** terminal status and `expectStep`; keep this read's ETag (D5 finding 1: otherwise a second stepper runs the model and its tools, e.g. a duplicate proposal, before its save fails);
  4. make one bounded Claude call and run its tools;
  5. save with `onlyIfMatch` on the ETag from 3;
  6. release the lock in `finally`, only if `owner` is still ours (conditional overwrite with an expired value, §6).

  **Deadline model (D20):** each request takes `t0` at entry and stops upstream work at `FUNCTION_TIME_LIMIT_MS − 1500 ms − elapsed` (never less than 1 s; `deadlineSignal` in `_lib/http.mts`). One step is one Claude call (`max_tokens` ≤ 8192, effort `medium`) plus its tool calls. Until the Free-plan synchronous limit is read and set (§8), a step that overruns is killed by the platform: the job stays at the same step and the lock expires after 60 s, so the client's retry is safe. The error envelope in that example is superseded by §2.4.

### 4.7 `GET /api/jobs/:id?after=<seq>` (console)
`after`: optional integer ≥ -1 (default -1). Returns at most 200 events after it.
```json
{
  "job": {
    "id": "job_01JF0000000000000000000000",
    "agent": "regulatory-affairs-specialist",
    "task": "Check the JP rule pack…",
    "status": "waiting_approval",
    "step": 5,
    "createdAt": "2026-12-12T15:00:00.000Z",
    "updatedAt": "2026-12-12T15:04:30.000Z",
    "createdBy": { "userId": "5d0c1c3e-8f1a-4b8e-9a51-1c2f3d4e5f60", "role": "super_admin" },
    "proposalId": "prp_01JF0000000000000000000000",
    "budget": { "stepsLeft": 15, "tokensLeft": 140000 }
  },
  "events": [ { "seq": 9, "type": "proposal", "at": "2026-12-12T15:04:30.000Z", "text": "Proposed 1 file", "proposalId": "prp_01JF0000000000000000000000" } ],
  "nextSeq": 10
}
```
`proposalId` is `null` until there is one. The Claude message history is never returned.

### 4.8 `GET /api/proposals/:id` (console)
```json
{
  "proposal": {
    "id": "prp_01JF0000000000000000000000",
    "agent": "regulatory-affairs-specialist",
    "source": "job",
    "jobId": "job_01JF0000000000000000000000",
    "repo": "jfoltz34/Finalizationinator",
    "branch": "main",
    "baseCommit": "e119e57c0d4b6e3e6f7b2c1a9d8e7f6a5b4c3d2e",
    "message": "rules(jp): add gelatin BSE requirement",
    "rationale": "MHLW notice (source URL)",
    "status": "pending",
    "contentHash": "sha256:3f2a0000000000000000000000000000000000000000000000000000000000aa",
    "createdAt": "2026-12-12T15:04:30.000Z",
    "expiresAt": "2026-12-13T15:04:30.000Z",
    "createdBy": { "userId": "5d0c1c3e-8f1a-4b8e-9a51-1c2f3d4e5f60", "role": "super_admin" },
    "executable": false,
    "stepUpRequired": true,
    "truncated": false,
    "redFlags": [],
    "files": [
      {
        "path": "data/rules/jp.json",
        "action": "update",
        "bytes": 18211,
        "allowed": true,
        "executable": false,
        "diff": { "unified": "--- a/data/rules/jp.json\n+++ b/data/rules/jp.json\n@@ -40,6 +40,14 @@\n", "added": 8, "removed": 0, "truncated": false }
      }
    ],
    "approvedBy": null,
    "commitSha": null,
    "commitUrl": null,
    "rejectedBy": null,
    "rejectReason": null
  }
}
```
- `diff` is generated **server-side** from the base file at `baseCommit` and the stored content, never by the model (SEC-AI-04). The UI renders it with `textContent` and `+`/`−` markers. `diff.unified` is capped at 200 KB (`truncated: true` beyond that).
- `executable` (per file and overall) = `isExecutablePath` from `_lib/allowlist.mts` (SEC-PATH-07). The UI shows "Executable change: runs in every visitor's browser".
- `redFlags`: the string codes returned by `redFlags(files)` in `_lib/allowlist.mts` (SEC-PATH-06), each code at most once. The complete code list:
  - every allowed path: `external_script`, `eval`, `foreign_fetch`, `service_worker` (`serviceWorker.register`, `importScripts`), `secret_like`, `base64_blob`, `csp_meta` (`<meta http-equiv>` CSP or refresh), `iframe`;
  - executable paths only (SEC-PATH-07): `token_access` (`localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, `auth-token`, `Authorization`, `getSession`, `createClient(`, `supabase.co`), `approve_call` (`/api/proposals`, `approve`), `html_sink` (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `postMessage`), `dynamic_import` (`import(`).
  
  Non-empty means a second confirmation (428 `confirm_required`) and a "security review" badge. An unknown code from `allowlist.mts` is a test failure.
- `allowed` is `checkPath` recomputed on every GET.
- `stepUpRequired` is always `true` (D8: step-up on every Approve).
- `truncated` (top level, boolean): `true` when any file's diff is truncated **or** a file has no stored diff entry. Approve then answers `422 diff_truncated` (D27); the UI disables Approve and says the change is too large to review here.
- `status` ∈ `pending | approving | committed | rejected | stale | failed`.
- The full new file contents are **not** returned (only the diff).
- Approve dialog text: "Commit N files to main in `<repo>` and redeploy the live site." It also asks for a fresh 6-digit authenticator code (§4.9).

### 4.9 `POST /api/proposals/:id/approve` (approve; docs/07 §9)
Request (cap 1 KB):
```json
{ "contentHash": "sha256:3f2a0000000000000000000000000000000000000000000000000000000000aa", "confirmRedFlags": true }
```
`contentHash` required. `confirmRedFlags` is required as `true` when the proposal has red flags, otherwise optional.

**Step-up in the browser (D8):** the Approve dialog asks for a TOTP code and calls `supabase.auth.mfa.challenge({ factorId })` then `mfa.verify({ factorId, challengeId, code })`, which returns a refreshed session. It then sends the Approve request with that session's access token. Whether verify inside an existing aal2 session refreshes the `amr` `totp` timestamp is **[verify]** (B1). If it doesn't, step-up needs another mechanism, and the lead is told before release.

Server order (stop at the first failure; IDs from docs/07 §9):

| # | Control | Check | Failure |
|---|---|---|---|
| 1 | SEC-APPR-01 | POST, JSON, `Origin`, `Sec-Fetch-Site` (§2.3) | 403 `forbidden_origin` / 415 |
| 2 | SEC-APPR-02 | `requireUser(req, { forceGetUser: true })`: configured mode plus getUser, `id === sub` | 401 `unauthorized` |
| 3 | SEC-APPR-03 | `requireRole(user, ["super_admin"], { aal: "aal2", strictAal: true })`: fresh role read; `REQUIRE_AAL2=false` does **not** apply | 403 `forbidden_role` / `mfa_required` |
| 4 | SEC-APPR-04 | `requireStepUp(user)`: newest `amr` entry with `method: "totp"` has `timestamp` ≥ now − 600 s | 403 `step_up_required` |
| 5 | SEC-APPR-05 | context gate: `CONTEXT === "production"`, or (`CONTEXT !== "production"` and `ALLOW_TEST_APPROVE === "1"` and `GITHUB_API_URL` is **set and loopback**: protocol `http:`/`https:`, hostname `127.0.0.1`, `localhost` or `::1` (SEC-ENV-03, R1); unset or any other host → denied); then rate limit `approve`; then body schema | 403 `approve_disabled_in_context` / 429 / 400 |
| 6 | SEC-APPR-06 | take the **in-process try-lock** for `prp:<id>` (a second Approve of the same proposal in the same function instance → `409 not_pending` at once). Then load the proposal (strong). It must be `pending`, or `approving` with `approvingUntil` in the past (a crashed approve). `createdAt` ≤ 24 h. **No file's `diff.truncated` is `true`, and every file has a stored diff entry** (D27; a missing entry fails closed; refused here, before the lease, so the status stays `pending` and no `approve_attempt` is written; `approve_denied` is). Then **consume**: set `status: "approving"`, `approvingUntil: now + 120 s` with `onlyIfMatch: <etag>` | 404 / 409 `not_pending` / 410 `expired` / 422 `diff_truncated` |
| 7 | SEC-APPR-07 | recompute `contentHash` from storage, compare with the body; re-run `checkProposal` and `redFlags` on the stored files; red flags need `confirmRedFlags === true` | 409 `hash_mismatch` / 422 `invalid` / 428 `confirm_required` |
| 8 | SEC-APPR-08 | write the `approve_attempt` audit event **before any GitHub call**; if the write fails, stop (fail closed, SEC-AUD-03). Take `lock:commit` (`onlyIfNew`, 60 s TTL). Then **re-read the proposal (strong)** under the lock: it must still be `approving` with the `approvingUntil` this request wrote (our lease), otherwise stop (R1) | 503 `audit_unavailable` / 409 `commit_busy` / 409 `not_pending` |
| 9 | SEC-APPR-09 | GitHub ([09 Option B](09-github-commits.md)): read `main` HEAD. **Recovery first:** if HEAD's commit message carries the exact trailer line `Proposal: <this id>` (a crashed earlier Approve that landed), record `committed` with `recovered: true` and make **no** new commit; this runs before the stale check. Otherwise, if HEAD ≠ `baseCommit` and any touched file's blob ≠ its `beforeSha` (or a `create` path now exists) → `stale`. Otherwise build one tree on HEAD (mode `100644`), one commit with the server trailers, and `PATCH` the ref with `force: false`. A PATCH `422`: re-read `main`. If it now equals our new commit → committed (`recovered`). If `main` moved → redo step 9 once from the new HEAD (stale check included), then `stale`. If `main` did **not** move → `502 upstream_error`, proposal back to `pending` (nothing changed on GitHub). A PATCH timeout or network error is **never re-sent**: re-read `main` (bounded by the request deadline, and skipped when less than 200 ms remain); equal to our commit → committed with `recovered: true`, otherwise `failed` | 409 `stale` / 502 `github_auth_failed` / 502 `upstream_error` / 504 `upstream_timeout` |
| 10 | SEC-APPR-10 | set `committed`, `commitSha`, `approvedBy`; audit `approve_committed`; release the lock in `finally` | — |

Status after a failure:
- **Back to `pending`** for `hash_mismatch`, `invalid`, `confirm_required`, `audit_unavailable`, `commit_busy`, for GitHub errors raised **before** the ref `PATCH`, and for a PATCH `422` with `main` unmoved.
- **`committed`** (with `recovered: true` in the `approve_committed` audit event) when a PATCH timed out or got a 422 but `main` now points at our commit, or when `main` HEAD already carries this proposal's `Proposal:` trailer.
- **Unchanged** for every failure up to and including step 6 (`diff_truncated`, `expired`, `not_pending`, and the auth, context and body checks).
- **Unchanged** for `not_pending` at step 8: the lease belongs to another request, so this one releases the commit lock and touches nothing else.
- **`stale`** for `stale`.
- **`failed`** when the ref `PATCH` itself failed with something other than 422 and the re-read does not show our commit on `main`.

Each failure from step 5 on writes `approve_denied` with the code (auth failures at steps 2–4 write `auth_denied`).

Commit message (the model's `message`, then trailers added by the server only; SEC-AI-03, -04):
```
<message>

Agent: <agent name>
Proposal: <prp id>
Approved-by: supabase-user <uuid>
```

`200`:
```json
{ "proposalId": "prp_01JF0000000000000000000000", "status": "committed", "commitSha": "0123456789abcdef0123456789abcdef01234567", "commitUrl": "https://github.com/jfoltz34/Finalizationinator/commit/0123456789abcdef0123456789abcdef01234567", "files": 1 }
```

### 4.10 `POST /api/proposals/:id/reject` (console)
Request (cap 2 KB): `{ "reason": "Wrong source." }`. `reason` is optional, ≤ 500 chars.
`200`: `{ "proposalId": "prp_…", "status": "rejected" }`. A proposal that isn't `pending` → `409 not_pending`. Audit `proposal_rejected`.

### 4.11 Agent tools (server-side only; L-9, SEC-AI-01..04)
| Tool | Input (strict JSON Schema, `additionalProperties: false`; unknown fields are **rejected**, SEC-AI-03) | Result to the model |
|---|---|---|
| `read_repo_file` | `{ "path": string ≤ 200 }` | file text (≤ 200 KB) at `main` HEAD, inside a `<data source="repo:<path>">` block, or `{ "ok": false, "errors": ["<code>"] }`. Paths checked with `checkReadPath` (SEC-PATH-05): ALLOW plus the read-only extras, and **DENY also blocks reads** (Q-1), so the model cannot read `src/app/**`, `netlify/**`, `supabase/**` and the rest of the DENY list (except the `.claude/agents` and `.claude/skills` carve-out in docs/07) |
| `propose_changes` | `{ "files": [{ "path": string ≤ 200, "content": string ≤ 204800 }] (1–10), "message": string 1–100, "rationale": string 1–4000 }` | `{ "ok": true, "proposalId": "prp_…" }` or `{ "ok": false, "errors": ["<code>"] }` |

- `message` is one line with no CR/LF or control characters, and must not match `/^\s*(agent|proposal|approved-by|reviewed-by|acked-by|tested-by|signed-off-by|co-authored-by)\s*:/i` (D24, SEC-AI-03). Only these trailer keys are refused, so Conventional Commits subjects such as `fix: …` or `docs: …` are allowed. A one-line message can never become a trailer anyway: the server appends its trailers after a blank line.
- `content: null` (a delete) is **refused in v1** with error code `delete_not_supported`. The server picks `action`:
  - `update` if the path exists at `baseCommit`, recording its blob SHA as `beforeSha`;
  - `create` otherwise.
- `checkProposal` (allow-list, deny-list, limits) runs at proposal time; if it fails, no proposal is stored. It runs again at approve time. The ALLOW and DENY lists are defined in docs/07 §4.1 and `_lib/allowlist.mts`, not here. DENY includes `src/app/**` (the shared runtime: auth, API client, page guards) and `src/pages/home/**` (Quinn D2-1), so Console Approve can change page content but not shared runtime code.
- The server sets `id`, `agent`, `createdBy`, `createdAt`, `baseCommit`, `beforeSha`, `diff`, `redFlags`, `executable` and `contentHash` (SEC-AI-04). It audits `proposal_created`.

### 4.12 `GET /api/audit?limit=50&before=<cursor>` (console; SEC-AUD-04)
`limit` 1–200 (default 50). `before` is the `nextCursor` from the previous page. Newest first; `nextCursor` is `null` on the last page.
```json
{ "events": [ { "id": "…", "ts": "2026-12-12T15:05:00.000Z", "context": "production", "requestId": "…", "type": "approve_committed", "userId": "5d0c1c3e-…", "role": "super_admin", "aal": "aal2", "route": "/api/proposals/:id/approve", "data": { "proposalId": "prp_…", "commitSha": "…", "paths": ["data/rules/jp.json"] } } ], "nextCursor": "…" }
```

---

## 5. Auth helpers: `netlify/functions/_lib/auth.mts` (owner B2)

Every function imports from this file. B3 and C1 code against these signatures (and stub them in tests until B2's file exists).

```ts
export type Role = "user" | "super_admin";
export type Aal = "aal1" | "aal2";

// Plain fields, no TS parameter properties: Node type stripping (how Functions and tests load .mts) cannot run them.
export class HttpError extends Error {
  status: number;                                  // 400..599
  code: string;                                    // a code from docs/13 §2.4
  headers: Record<string, string>;                 // e.g. { "Retry-After": "30" }
  extra: { currentStep?: number; path?: string };
  constructor(status: number, code: string,
              headers: Record<string, string> = {},
              extra: { currentStep?: number; path?: string } = {}) {
    super(code); this.name = "HttpError";
    this.status = status; this.code = code; this.headers = headers; this.extra = extra;
  }
}

export interface AuthUser {
  userId: string;                                      // JWT sub (UUID)
  email?: string;                                      // from verified claims or getUser; never returned by /api/me
  aal: Aal;                                            // "aal" claim; missing = "aal1"
  amr: { method: string; timestamp: number }[];        // "amr" claim; [] if missing
  token: string;                                       // raw access token, only for calls to Supabase as this user
}

/** 401 "unauthorized" | 503 "auth_unavailable" | 503 "config_error". forceGetUser adds a getUser call to the configured mode (Approve). */
export function requireUser(req: Request, opts?: { forceGetUser?: boolean }): Promise<AuthUser>;

/** Fresh profiles read. 403 "forbidden_role" | 403 "mfa_required" | 503 "auth_unavailable" (any non-200 profiles read, §5).
 *  With opts.aal === "aal2": when REQUIRE_AAL2 === "false" (exact string) and !opts.strictAal, an aal1 user passes with breakGlass: true. */
export function requireRole(user: AuthUser, roles: Role[], opts?: { aal?: "aal2"; strictAal?: boolean }): Promise<{ role: Role; breakGlass: boolean }>;

/** requireUser + requireRole(user, ["super_admin"], { aal: "aal2" }); writes the aal2_break_glass audit event when breakGlass is true.
 *  If that audit write fails → 503 "audit_unavailable" (fail closed: no console access without the record). */
export function requireConsole(req: Request): Promise<{ user: AuthUser; role: Role; breakGlass: boolean }>;

/** 403 "step_up_required" unless some amr entry has method "totp" and timestamp >= now - maxAgeSeconds (default 600). */
export function requireStepUp(user: AuthUser, opts?: { maxAgeSeconds?: number }): void;

/** Error body per §2.4. HttpError → status/code/headers/extra; anything else → 500 "internal". Never includes err.message or a stack. */
export function toResponse(err: unknown, requestId: string): Response;

/** Audit hand-off. auth.mts emits only these three types; the store is _lib/audit.mts (owner agent-console-engineer, §6.3). */
export interface AuthAuditEvent {
  type: "aal2_break_glass" | "config_error" | "forbidden_env_present";
  userId: string | null; role: Role | null; aal: Aal | null;
  route?: string | null; requestId?: string | null;
  data: Record<string, unknown>;
}
/** Registers the audit writer (audit.mts at start-up, or a test). null restores the default (dynamic import of ./audit.mts).
 *  A failed write of aal2_break_glass → 503 "audit_unavailable" (fail closed); config events are written once per instance. */
export function setAuditSink(fn: ((e: AuthAuditEvent) => unknown | Promise<unknown>) | null): void;
```

`requireUser` (SEC-AUTH-01..05, ADR-006):
- **Header and shape:** the header must be exactly `Authorization: Bearer <token>`. Before any network call the token must have 3 base64url segments, be ≤ 8 KB, have header `alg` ∈ {`ES256`, `RS256`}, and have `typ` absent or `JWT`. A token in the query or body is never read.
- **Modes**, chosen by `SUPABASE_JWT_VERIFY` (default `auto`; any other value → `503 config_error`):
  - `jwks`: an **own in-memory JWKS cache** at module scope (not `createRemoteJWKSet`): fetch `SUPABASE_URL + "/auth/v1/.well-known/jwks.json"` with a 3 s timeout, keep it ≤ 10 min, drop `oct` and non-ES256/RS256 keys, and let an unknown `kid` trigger at most 1 refetch per 60 s. Build the key set with `jose` `createLocalJWKSet({ keys })`. Then `jwtVerify(token, keySet, { algorithms: ["ES256", "RS256"], issuer: SUPABASE_URL + "/auth/v1", audience: "authenticated", clockTolerance: 30 })`. `sub` must be a UUID and the `role` claim must be `"authenticated"`. A token with `is_anonymous: true` → `401 unauthorized` (anonymous sign-ins are off, SEC-AUTH-12; this holds in every mode). Header `jku`/`jwk`/`x5u`/`x5c` and `oct` JWKs are ignored. An empty JWKS in this mode → `503 auth_unavailable`.
  - `getuser`: `GET SUPABASE_URL + "/auth/v1/user"` with `apikey: SUPABASE_PUBLISHABLE_KEY` and the Bearer token, timeout 5 s. It is valid only on `200` **and** `response.id === sub`. Then `aal`, `amr` and `exp` are read from the base64url-decoded payload (the server has just vouched for it).
  - `auto`: `jwks` when the JWKS has at least one ES256/RS256 key; otherwise `getuser`.
- **Never:** log the token, or trust `user_metadata`/`app_metadata`.

`requireRole` (SEC-AUTH-06, -08):
- Call `GET SUPABASE_URL + "/rest/v1/profiles?id=eq.<userId>&select=id,role"` with `apikey: SUPABASE_PUBLISHABLE_KEY`, `Authorization: Bearer <user.token>` and `Accept: application/json`, timeout 3 s.
- Accept only a `200` with **exactly one** row where `row.id === userId` and `role` ∈ {`user`, `super_admin`}. Anything else → `403 forbidden_role`.
- A `200` with zero rows, more than one row, or a bad row → `403 forbidden_role` (above). **Any non-`200` status** (including `401`), a network error or a timeout → `503 auth_unavailable` (fail closed; R1, ADR-005 amendment). The token was already verified, so a PostgREST refusal is an outage, not a sign-in problem.
- The role is never cached.
- Check order: role first (`forbidden_role`), then AAL (`mfa_required`).

`me.mts` uses `requireUser` + `requireRole(user, ["user", "super_admin"])` and returns §4.2.

All env reads go through one config module (SEC-ENV-02): `netlify/functions/_lib/config.mts` (owner B2). No other file reads these env names directly. Its exports:

| Export | Returns / use |
|---|---|
| `loadAuthConfig()` | `{ok: true, config: AuthConfig}` or `{ok: false, problem}`; validated once per instance. `ok: false` → `503 config_error` |
| `readEnv(name)` | the trimmed value or `undefined` (the only raw env reader) |
| `deployContext()`, `isProductionContext()` | `CONTEXT` (default `dev`) and `CONTEXT === "production"` |
| `requireAal2()` | `false` only for the exact string `REQUIRE_AAL2 === "false"` |
| `forbiddenEnvPresent()`, `FORBIDDEN_ENV_NAMES` | the forbidden names that are set (§8); non-empty → `503 config_error` |
| `PINNED_SUPABASE_URL`, `checkSupabaseUrl(raw, production)`, `checkPublishableKey(raw)`, `parseJwtVerifyMode(raw)` | SEC-ENV-04 and the `SUPABASE_JWT_VERIFY` check (`null` = invalid) |
| `isLoopbackUrl(u)` | hostname `127.0.0.1`, `localhost` or `::1`, protocol `http:`/`https:` |
| `resolveUpstreamBaseUrl(name, defaultUrl)` | for `ANTHROPIC_BASE_URL` / `GITHUB_API_URL` (SEC-ENV-03): `{ok: true, url, overridden, ignoredOverride}` or `{ok: false, problem: "override_not_loopback"}`. `ignoredOverride: true` (production) → the caller audits `config_override_ignored` once; `ok: false` → `503 config_error`, no request leaves. Use it for every Claude and GitHub call, and for the Approve context gate (§4.9 step 5) |
| `DEFAULT_ANTHROPIC_BASE_URL`, `DEFAULT_GITHUB_API_URL` | the hard-coded production upstreams |

---

## 6. Stored records (Netlify Blobs)

Every key starts with the deploy context, `${ctx}:` with `ctx = CONTEXT || "dev"` (SEC-CTX-01). State stores use `consistency: "strong"`.

| Store | Key | Value |
|---|---|---|
| `jobs` | `${ctx}:job/<jobId>` | job record (§6.1) |
| `jobs` | `${ctx}:lock/<jobId>` | `{ "until": "<ISO>", "owner": "<random UUID>" }` (60 s TTL; released only by its owner, by a conditional overwrite (`onlyIfMatch` on the etag just read) with an already-expired value `{ "until": "1970-01-01T00:00:00.000Z", "owner": null }`, because Blobs has no conditional delete; an expired value counts as free) |
| `jobs` | `${ctx}:idem/<userId>/<Idempotency-Key>` | `{ "jobId": "…", "at": "<ISO>" }` (24 h) |
| `proposals` | `${ctx}:prp/<prpId>` | proposal record (§6.2) |
| `proposals` | `${ctx}:lock:commit` | `{ "until": "<ISO>", "owner": "<random UUID>" }` (60 s TTL; released only by its owner, by a conditional overwrite (`onlyIfMatch` on the etag just read) with an already-expired value `{ "until": "1970-01-01T00:00:00.000Z", "owner": null }`, because Blobs has no conditional delete; an expired value counts as free) |
| `audit` | `${ctx}:audit/<13-digit (9999999999999 − epoch ms)>-<requestId>` | audit event (§6.3). The inverted time makes a prefix list return newest first |
| `ratelimit` | `${ctx}:rl:<kind>:<subject>:<windowStart>` | `{ "count": n }` |

**Lock acquisition (W7):** a conditional write that reports success is not taken as proof, because the local Blobs server showed `onlyIfNew` is not atomic under concurrency (live service **[verify]**). `acquireLock` reads the key back (strong) and owns the lock only if the stored `owner` is its own. Before the Blobs lock, job-step and Approve also take an **in-process try-lock** (a `Set` per function instance; never waits), so concurrent requests on one instance never reach Claude or GitHub twice. A cross-instance race can still cost one duplicate Claude call, bounded by the step budget (accepted risk, docs/07); the Approve lease, the strong re-read under `lock:commit` and the stale rule still prevent a double commit.

### 6.1 Job record
```json
{
  "id": "job_01JF0000000000000000000000", "agent": "regulatory-affairs-specialist", "model": "sonnet",
  "task": "…", "status": "queued",
  "step": 0, "maxSteps": 20, "tokenBudget": 160000, "tokensUsed": 0,
  "createdAt": "2026-12-12T15:00:00.000Z", "updatedAt": "2026-12-12T15:00:00.000Z",
  "createdBy": { "userId": "5d0c1c3e-8f1a-4b8e-9a51-1c2f3d4e5f60", "role": "super_admin" },
  "messages": [], "events": [], "nextSeq": 0,
  "proposalId": null, "error": null
}
```
- `status` ∈ `queued | running | waiting_approval | done | failed | cancelled`.
- `messages` (the Claude conversation) is server-only.
- `events` keeps the last 200 events: `{ seq, type, at, text?, tool?, ok?, error?, proposalId? }`, with `type` ∈ `text | tool_use | proposal | error | budget`. A failed `tool_use` event carries `error` (same rule as §4.4: `^[a-z_]{1,40}$`, otherwise `"internal"`; list in [08](08-long-running-agent-jobs.md)); §4.7 returns these events unchanged.
- **Token budget:** `tokensUsed` adds, per step, `input_tokens + cache_creation_input_tokens + output_tokens` from the Claude `usage`. Cache reads are not counted (they re-read the same prefix at 0.1× price; the monthly spend cap still covers them, D15). The first step's cache write of the agent's prompt (up to ~50k tokens) uses about a third of the 160 000 budget.
- A record over 4 MB fails the job (`error: "state_too_large"`) instead of growing.

### 6.2 Proposal record (extends [06 §4](06-agent-console.md))
```json
{
  "id": "prp_01JF0000000000000000000000", "agent": "regulatory-affairs-specialist", "source": "chat", "jobId": null,
  "repo": "jfoltz34/Finalizationinator", "branch": "main", "baseCommit": "e119e57c0d4b6e3e6f7b2c1a9d8e7f6a5b4c3d2e",
  "message": "rules(jp): add gelatin BSE requirement", "rationale": "…",
  "changes": [ { "path": "data/rules/jp.json", "action": "update", "mode": "100644", "content": "…full new file…", "beforeSha": "0123456789abcdef0123456789abcdef01234567", "bytes": 18211 } ],
  "diff": [ { "path": "data/rules/jp.json", "unified": "…", "added": 8, "removed": 0, "truncated": false } ],
  "redFlags": [], "executable": false,
  "contentHash": "sha256:3f2a0000000000000000000000000000000000000000000000000000000000aa",
  "status": "pending", "approvingUntil": null,
  "createdAt": "2026-12-12T15:04:30.000Z", "expiresAt": "2026-12-13T15:04:30.000Z",
  "createdBy": { "userId": "5d0c1c3e-8f1a-4b8e-9a51-1c2f3d4e5f60", "role": "super_admin" },
  "approvedBy": null, "rejectedBy": null, "rejectReason": null,
  "commitSha": null, "staleAt": null, "failure": null
}
```
- `source` ∈ `chat | job`; `jobId` is `null` for chat proposals.
- `status` ∈ `pending | approving | committed | rejected | stale | failed`. `approving` is a short lease (`approvingUntil`) held while one Approve runs.
- `approvedBy` / `rejectedBy`: `null` or `{ "userId": "…", "role": "super_admin", "aal": "aal2", "at": "<ISO>" }`.
- **`contentHash`** = `contentHash(files)` exported by `_lib/allowlist.mts` (SEC-PATH-04). It equals `"sha256:" + lowercase hex SHA-256` of the UTF-8 string `JSON.stringify(changes sorted by path (code-unit order) → { path, mode, content })`, with keys in exactly that order and `mode` always `"100644"`. It is computed at creation, shown in §4.8, sent back on Approve and recomputed at approve time.

### 6.3 Audit event (SEC-AUD-01, -02)
```json
{
  "id": "<key without the ctx prefix>",
  "ts": "2026-12-12T15:05:00.000Z",
  "context": "production",
  "requestId": "…",
  "type": "approve_committed",
  "userId": "5d0c1c3e-8f1a-4b8e-9a51-1c2f3d4e5f60",
  "role": "super_admin",
  "aal": "aal2",
  "route": "/api/proposals/:id/approve",
  "data": { "proposalId": "prp_…", "commitSha": "…", "paths": ["data/rules/jp.json"] }
}
```
- `type` comes from SEC-AUD-02:
  - auth and config: `auth_denied` (`data.code`), `aal2_break_glass`, `config_error`, `config_override_ignored`, `forbidden_env_present`, `rate_limited` (these three config types are R1's `config.error`, `config.override_ignored` and `config.forbidden_env`, spelled snake_case per SEC-AUD-02);
  - chat and jobs: `chat_start` (agent, model), `job_start`, `job_step` (tokens);
  - proposals: `proposal_created` (`createdBy`, paths, `contentHash`, red flags, executable), `approve_attempt`, `approve_denied` (`data.code`), `approve_committed`, `proposal_rejected`.
- `userId`/`role`/`aal` are `null` when there was no valid token.
- **Never** tokens, keys, emails, passwords, prompt text, file content or raw request bodies. `data.ip` appears **only** on `auth_denied` and `rate_limited` events.

---

## 7. `src/data/resources.json` (owner B5; rendered by B4/C2)

An array of link entries, rendered on `/resources/` grouped by `group` in first-seen order, with `textContent` only and `rel="noopener noreferrer"`.

```json
[
  { "group": "Data APIs", "title": "eCFR API documentation", "url": "https://www.ecfr.gov/developers/documentation/api/v1", "why": "Source for US regulation text (21 CFR) cited in rule packs.", "official": true }
]
```

JSON Schema (draft 2020-12):
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://finalizationinator.example/schemas/resources.schema.json",
  "type": "array",
  "minItems": 1,
  "maxItems": 300,
  "items": {
    "type": "object",
    "required": ["group", "title", "url", "why", "official"],
    "additionalProperties": false,
    "properties": {
      "group": { "type": "string", "minLength": 1, "maxLength": 60 },
      "title": { "type": "string", "minLength": 1, "maxLength": 120 },
      "url": { "type": "string", "maxLength": 500, "pattern": "^https://[^\\s]+$" },
      "why": { "type": "string", "minLength": 1, "maxLength": 300 },
      "official": { "type": "boolean" }
    }
  }
}
```
A code check adds one more rule: no two entries share a `url`. `official: true` means the publisher is the authority itself (a regulator, the API owner, or the vendor's own docs).

---

## 8. Environment variables (SEC-ENV)

Set in Netlify (Site configuration → Environment variables). Secrets are Functions scope only and never carry a `VITE_` prefix ([04](04-netlify-architecture.md), ADR-006).

| Name | Scope | Required | Default | Production | Test value (`tests/setup/env.test.mjs`) |
|---|---|---|---|---|---|
| `VITE_SUPABASE_URL` | Builds (inlined; feeds the CSP, L-8) | yes | — | `https://hifazyjrnbhkchlrzyqq.supabase.co` | `http://127.0.0.1:54321` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Builds (inlined; public by design, not committed, not marked secret) | yes | — | the project's `sb_publishable_…` key | `sb_publishable_TEST_ONLY` |
| `SUPABASE_URL` | Functions | yes | — | must be exactly `https://hifazyjrnbhkchlrzyqq.supabase.co` (SEC-ENV-04) | `http://127.0.0.1:54321` |
| `SUPABASE_PUBLISHABLE_KEY` | Functions | yes | — | same publishable key | `sb_publishable_TEST_ONLY` |
| `SUPABASE_JWT_VERIFY` | Functions | no | `auto` | `auto` (D1) | `auto` |
| `REQUIRE_AAL2` | Functions | no | on | unset or `true`; exactly `false` is the audited break-glass (never unlocks Approve) | `true` |
| `ANTHROPIC_API_KEY` | Functions, secret | for chat/jobs | — | the key (set a Claude Console spend limit first, D15) | `test-anthropic-key` |
| `ANTHROPIC_BASE_URL` | Functions, test-only | no | `https://api.anthropic.com` | **unset**; ignored + audited in production; loopback hosts only elsewhere (SEC-ENV-03) | `http://127.0.0.1:54322` |
| `GITHUB_TOKEN` | Functions, secret, production context only | for Approve and `read_repo_file` | — | fine-grained PAT (ADR-003) | `test-github-token` |
| `GITHUB_REPO` | Functions | no | `jfoltz34/Finalizationinator` | `jfoltz34/Finalizationinator` (D13) | `test-owner/test-repo` |
| `GITHUB_API_URL` | Functions, test-only | no | `https://api.github.com` | **unset**; same rule as `ANTHROPIC_BASE_URL` | `http://127.0.0.1:54323` |
| `ALLOW_TEST_APPROVE` | Functions, test-only | no | unset | **never set** | `1` |
| `CONTEXT`, `URL`, `DEPLOY_PRIME_URL` | Netlify-provided (set them yourself for local runs) | — | — | Netlify's values; not used for the production Origin check (`SITE_URL` is) | `CONTEXT=dev`, `URL=http://localhost:8888` (outside production the Origin check uses `DEPLOY_PRIME_URL`, then `URL`, then `http://localhost:8888` in `dev` only, §2.5) |
| `SITE_URL` | Functions | yes in production | — | the production origin, e.g. `https://<site>.netlify.app` (D21). **The production Origin check reads only this**, never `URL` or `DEPLOY_PRIME_URL`; missing → `503 config_error` on every POST | `http://localhost:8888` (set by `tests/setup/env.test.mjs`; read only in production) |
| `FUNCTION_TIME_LIMIT_MS` | Functions | no | `26000` | the real Free-plan synchronous limit in ms, set by the owner (D20) **[verify]**; values outside 2000–900000 fall back to the default | unset |

- **Forbidden names** (SEC-ENV-05; gated routes `503 config_error` and the build fails if any is set): `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `APP_PASSWORD_HASH`, `SESSION_SECRET`.
- `OPENFDA_API_KEY` and `DATAWEB_TOKEN` (docs/02) belong to the data-API proxies, which are not part of this build.
- **Local ports:** app 8888, Supabase mock 54321, Anthropic mock 54322, GitHub mock 54323. Tests never call the real GitHub repo or `api.anthropic.com`.

---

## 9. Changing this contract
- **Additive changes** (a new optional field, or an event type clients may ignore) need a note here and a NEEDS line to the consumers.
- **Breaking changes** need, in the same change:
  - the orchestrator's go-ahead;
  - a version bump at the top of this file;
  - updates to the B2, B3 and C1 code, the front end and the tests.

  Examples: renamed fields, new required fields, a changed auth level.
- **Security-related changes** need a `security-expert` review: auth levels, error leakage, the Approve order, env handling.
