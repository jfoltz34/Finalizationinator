# 13 — App contract: pages, API routes, shapes, auth helpers, env vars

**This file is the single source of truth** for the interfaces between the front end, the Netlify Functions and the tests. Tasks B2, B3, B4, B5, C1, C2 and C5 build against it; D5 checks the code against it. If the code needs a different shape, change this file first (owner: `software-architect`) and tell the other builders. Do not fork it.

Binding decisions behind it: [ADR-001](decisions.md) (Approve = one fast-forward commit to `main`), [ADR-002](decisions.md) (Netlify Free, step loop), [ADR-003](decisions.md) (fine-grained PAT), [ADR-004](decisions.md) (Supabase Auth), [ADR-005](decisions.md) (roles, RLS, super_admin + aal2 console), [ADR-006](decisions.md) (publishable key only). Security controls: [07](07-agent-console-security.md). Step loop: [08](08-long-running-agent-jobs.md). Commits: [09](09-github-commits.md). Auth flows and owner setup: `docs/11-supabase-auth.md`.

Version: 1 (2026-12-12). Words in `code` are exact names.

---

## 1. Page map

Vite 8 multi-page app, vanilla JS ES modules, output `dist/`. Shared code in `src/app/`, per-page code in `src/pages/<page>/`, design tokens in `src/styles/tokens/{ios,android}.css`. Platform detection sets `<html data-platform="ios|android|other">`.

| URL | Entry HTML | Page code | Who can see it (UX guard only; the API is the real gate) | API calls |
|---|---|---|---|---|
| `/` | `index.html` | `src/pages/home/` | everyone | `GET /api/me` if signed in (for the header and super_admin shortcuts) |
| `/auth/` | `auth/index.html` | `src/pages/auth/` | everyone | none (talks to Supabase through supabase-js) |
| `/agents/` | `agents/index.html` | `src/pages/agents/` | page loads for everyone; data only for super_admin + aal2 | `/api/me` first, then the console routes |
| `/how-it-works/` | `how-it-works/index.html` | `src/pages/how-it-works/` | everyone | none |
| `/resources/` | `resources/index.html` | `src/pages/resources/` | everyone | none (imports `src/data/resources.json` at build) |
| `/guide/` | `guide/index.html` | `src/pages/guide/` | everyone | none |

### 1.1 Header and footer (every page, from `src/app/`)
- **Header nav**, in this order: Home (`/`), Agents (`/agents/`), How it works (`/how-it-works/`), Resources (`/resources/`), Guide (`/guide/`). The current page link has `aria-current="page"`.
- **Account area** in the header: signed out → "Sign in" link to `/auth/?mode=signin&next=<current path>`. Signed in → the user's email (from the supabase-js session, shown with `textContent`) and a "Sign out" button (`supabase.auth.signOut()`, then go to `/`).
- **Footer:** the same five links, the line "Regulatory content is research, not legal advice.", and a link to the GitHub repo.
- The Agents link is shown to everyone. A non-super_admin who opens `/agents/` sees "This page is for super_admin" and no console data is fetched.

### 1.2 `/auth/` modes (`?mode=`)
| `mode` | Purpose | supabase-js calls | Next |
|---|---|---|---|
| `signin` (default) | email + password; "Continue with Google" | `signInWithPassword`; `signInWithOAuth({ provider: "google", options: { redirectTo: "<origin>/auth/?mode=callback" } })` | `next` (or `/`); super_admin at `aal1` with a TOTP factor → `mfa` |
| `signup` | create account | `signUp({ email, password, options: { emailRedirectTo: "<origin>/auth/?mode=callback" } })` | "Check your email" message (same text whether or not the address exists) |
| `forgot` | request a reset email | `resetPasswordForEmail(email, { redirectTo: "<origin>/auth/?mode=reset" })` | same generic message every time |
| `reset` | set a new password (arrives from the email link) | `exchangeCodeForSession(code)` if `?code=` is present, then `updateUser({ password })` | `/auth/?mode=signin` |
| `callback` | finish Google sign-in or email confirmation | `exchangeCodeForSession(code)` | `next` (or `/`) |
| `mfa` | enrol TOTP (QR + secret shown once) or verify | `mfa.listFactors`, `mfa.enroll({ factorType: "totp" })`, `mfa.challenge`, `mfa.verify`; `mfa.getAuthenticatorAssuranceLevel` | `next` (or `/agents/`) |

- The supabase-js client is `createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { flowType: "pkce" } })` in `src/app/supabase.js`. Sessions persist in `localStorage` (supabase-js default).
- `next` is accepted only if it is a same-origin path: it starts with `/`, does not start with `//` or `/\`, and has no scheme. Anything else becomes `/`.
- Error text is generic: "Email or password is incorrect, or the email isn't confirmed yet." Never say whether an account exists.
- Redirect URLs the owner adds to the Supabase allow-list (exact, no wildcards): `https://<site>/auth/?mode=callback`, `https://<site>/auth/?mode=reset`, and the same two on `http://localhost:8888` (D6: no Deploy Preview URLs).

### 1.3 `src/app/api.js` (browser → Functions)
`api(path, { method = "GET", body, signal })`:
1. Gets the access token from `supabase.auth.getSession()`; sends `Authorization: Bearer <access_token>`. Always sends `Accept: application/json`; for POST also `Content-Type: application/json` and `JSON.stringify(body)`. Same-origin only (paths start with `/api/`).
2. `401` → call `supabase.auth.refreshSession()` once and retry once; still `401` → go to `/auth/?mode=signin&next=<current path>`.
3. `403` with `error: "mfa_required"` → go to `/auth/?mode=mfa&next=<current path>`. Other `403` → show "You're not allowed to do this." (no redirect).
4. `429` → show "Too many requests. Try again in N seconds." (N from `Retry-After`).
5. Any other non-2xx → show a generic message plus the `requestId` from the body.
6. Never caches responses; never logs tokens.

---

## 2. Conventions for every `/api/*` route

### 2.1 Transport
- Same origin. Each route is one file in `netlify/functions/*.mts` with `export const config = { path: "/api/..." }`; shared code in `netlify/functions/_lib/`.
- Request bodies are JSON (UTF-8). Every response carries `Cache-Control: no-store` and `X-Request-Id: <requestId>`.
- `requestId` = Netlify's `context.requestId`, or `crypto.randomUUID()` when it is missing (local runner).

### 2.2 Auth levels
| Level | Meaning | Helper calls (§5) |
|---|---|---|
| `public` | no token needed | none |
| `user` | any signed-in user, any AAL | `requireUser(req)` then `requireRole(user, ["user", "super_admin"])` |
| `console` | `super_admin` and `aal2` (break-glass allowed, audited) | `requireConsole(req)` = `requireUser` + `requireRole(user, ["super_admin"], { aal: "aal2" })` |
| `approve` | `super_admin` and `aal2`, **no break-glass**, plus a getUser call | `requireUser(req, { forceGetUser: true })` + `requireRole(user, ["super_admin"], { aal: "aal2", strictAal: true })` |

### 2.3 Order of checks in every handler
1. Method (`405 method_not_allowed`, header `Allow`).
2. For POST: `Origin` must be an allowed origin (§2.5), else `403 forbidden_origin`; `Content-Type` must start with `application/json`, else `415 unsupported_media_type`.
3. Auth (§2.2): `401` or `403`.
4. Rate limit (§2.6): `429`.
5. Body: `Content-Length` (or bytes read) over the route's cap → `413 payload_too_large`; not JSON → `400 invalid_json`; fails the route's schema → `400 invalid_request`. Path params that don't match their pattern → `404` (the matching `*_not_found`).
6. Route work.

### 2.4 Error body
Every non-2xx response that is not the SSE stream itself is:
```json
{ "error": "<code>", "requestId": "<requestId>" }
```
- `error` is a code from the table below, never free text. No `message`, stack trace, upstream body, env value or token.
- Only these extra fields are allowed: `currentStep` (integer, with `step_mismatch`), `path` (the first rejected repo path, with `path_not_allowed` and `validation_failed`).
- `429` and retryable `409`/`502`/`503`/`504` responses send `Retry-After: <seconds>`.
- Implemented once as `toResponse(err, requestId)` in `_lib/auth.mts` (§5).

| Status | `error` code | When | Retry? |
|---|---|---|---|
| 400 | `invalid_json` | body isn't JSON | no |
| 400 | `invalid_request` | body or query fails the route's schema | no |
| 401 | `unauthenticated` | no `Authorization: Bearer`, malformed, bad signature, wrong `iss`/`aud`, expired, or getUser says invalid | after refresh, once |
| 403 | `forbidden_origin` | POST `Origin` missing or not allowed | no |
| 403 | `forbidden_role` | role not in the route's list (includes "no profile row") | no |
| 403 | `mfa_required` | role OK but `aal` is not `aal2` (console, approve) | after `/auth/?mode=mfa` |
| 403 | `forbidden_context` | Approve outside production without the test switch (L-12) | no |
| 404 | `not_found` | unknown route | no |
| 404 | `agent_not_found` | `:name` isn't in `agents.json` or fails `^[a-z0-9]+(-[a-z0-9]+)*$` | no |
| 404 | `job_not_found` | bad `job_` id or no record | no |
| 404 | `proposal_not_found` | bad `prp_` id or no record | no |
| 405 | `method_not_allowed` | wrong method | no |
| 409 | `step_mismatch` | `job.step !== expectStep` (body has `currentStep`) | resync with `GET /api/jobs/:id` |
| 409 | `job_busy` | another request holds the job lock, or the job changed during the step | yes, `Retry-After` |
| 409 | `job_finished` | job is `waiting_approval`, `done`, `failed` or `cancelled` | no |
| 409 | `proposal_not_pending` | approve/reject on a proposal that isn't `pending` | no |
| 409 | `proposal_expired` | proposal older than 24 h | no |
| 409 | `hash_mismatch` | the `contentHash` sent ≠ the hash recomputed from the stored files | no (reload the proposal) |
| 409 | `stale` | `main` moved and a touched file changed since `baseCommit`; proposal is now `stale` | no (ask the agent to re-propose) |
| 409 | `commit_busy` | another approve holds the commit lock | yes, `Retry-After` |
| 413 | `payload_too_large` | body over the route's cap | no |
| 415 | `unsupported_media_type` | POST without `application/json` | no |
| 422 | `path_not_allowed` | a path fails normalisation, is denied, or isn't allowed (body has `path`) | no |
| 422 | `validation_failed` | file count/size limits, not UTF-8 text, JSON doesn't parse, or a rule pack fails its schema (body may have `path`) | no |
| 422 | `confirmation_required` | proposal has red flags and the body lacks `"confirmRedFlags": true` | after the second confirmation |
| 429 | `rate_limited` | per-user (or per-IP) limit hit | yes, `Retry-After` |
| 500 | `internal` | anything unexpected | once |
| 502 | `upstream_error` | Claude, GitHub or Supabase answered with an error | yes, backoff, max 3 |
| 502 | `github_auth_failed` | GitHub answered 401 (UI says "GitHub token expired or invalid; ask the owner to rotate it", ADR-003) | no |
| 503 | `not_configured` | a required env var for this route is missing (e.g. `SUPABASE_URL`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`) | no |
| 503 | `auth_unavailable` | JWKS, getUser or the profile read timed out or failed (fail closed) | yes |
| 504 | `upstream_timeout` | an upstream `AbortSignal.timeout` fired | yes, backoff, max 3 |

### 2.5 Allowed origins (POST `Origin` check)
- Always: the origin of Netlify's `URL` env var.
- When `CONTEXT !== "production"` only: also the origin of `DEPLOY_PRIME_URL` (if set) and `http://localhost:8888`.
- Compare the full origin string (scheme + host + port). A missing `Origin` on a POST is rejected.

### 2.6 Rate limits (Blobs counters, fixed 1-hour windows, keyed by user id)
| Bucket | Routes | Limit |
|---|---|---|
| `read` | `GET /api/me`, `/api/agents`, `/api/jobs/:id`, `/api/proposals/:id`, `/api/audit` | 600 / hour |
| `chat` | `POST /api/agents/:name/chat` | 30 / hour |
| `job_create` | `POST /api/agents/:name/jobs` | 10 / hour; and at most 3 jobs in `queued` or `running` per user |
| `job_step` | `POST /api/jobs/:id/step` | 240 / hour |
| `approve` | `POST /api/proposals/:id/approve` | 10 / hour |
| `reject` | `POST /api/proposals/:id/reject` | 30 / hour |
| `auth_fail` | any route that ends in `401`, counted **per IP** (Netlify `context.ip`) | 60 / 10 min, then `429` before any token work |

Starting values; tune in `_lib/ratelimit.mts`. Monthly Claude spend is capped in the Claude Console (D11).

### 2.7 IDs and names
| Thing | Pattern |
|---|---|
| user id | the JWT `sub`, a UUID (`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`) |
| agent name | `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 64 chars |
| job id | `^job_[0-9A-HJKMNP-TV-Z]{26}$` (`job_` + ULID) |
| proposal id | `^prp_[0-9A-HJKMNP-TV-Z]{26}$` (`prp_` + ULID) |
| git SHA | `^[0-9a-f]{40}$` |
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

There is no `/api/auth/*` route ([ADR-004](decisions.md)). Unknown `/api/*` paths return `404 not_found` in the error body shape.

---

## 4. Routes in detail

### 4.1 `GET /api/health` (public)
No auth, no rate limit, no Blobs or upstream call.
```json
{ "ok": true, "commit": "dc0929a", "context": "production" }
```
- `commit`: first 7 chars of `COMMIT_REF`, or `null`. `context`: `CONTEXT`, or `"dev"`.
- Never reports which env vars are set.

### 4.2 `GET /api/me` (user)
```json
{
  "userId": "5d0c1c3e-8f1a-4b8e-9a51-1c2f3d4e5f60",
  "email": "lead@example.com",
  "role": "super_admin",
  "aal": "aal1",
  "mfaRequired": true,
  "consoleAccess": false
}
```
| Field | Type | Meaning |
|---|---|---|
| `userId` | string (UUID) | JWT `sub` |
| `email` | string or `null` | from the verified claims or getUser; shown only to this user |
| `role` | `"user"` \| `"super_admin"` | fresh `profiles.role` read; `"user"` if there is no row |
| `aal` | `"aal1"` \| `"aal2"` | from the verified token |
| `mfaRequired` | boolean | `role === "super_admin" && REQUIRE_AAL2 !== "false" && aal !== "aal2"` |
| `consoleAccess` | boolean | `role === "super_admin" && (aal === "aal2" \|\| REQUIRE_AAL2 === "false")` |

The UI uses `consoleAccess` and `mfaRequired` for page guards (UX only). A `user` gets `200` here, never `403`.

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
- `model` ∈ `opus | sonnet | haiku`; `modelId` from `_lib/models.mts` (`opus` → `claude-opus-5-5`, `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`). Any other value fails the build.
- `personality` falls back to `description` when the front matter has none. `color` is the front-matter value or `null`.
- `knowledge.files[].status`: `included` (whole file in the prompt) or `truncated` (cut at the 200 KB per-agent cap; files after the cut are listed as `truncated` with the bytes they would have added). Only text files are listed (L-3 rules).
- **Never** returns the agent body, skill bodies or knowledge text. The system prompt stays server-side.

### 4.4 `POST /api/agents/:name/chat` (console, streaming)
Request (cap 256 KB):
```json
{ "messages": [
    { "role": "user", "content": "Does the JP pack cover gelatin?" },
    { "role": "assistant", "content": "It doesn't yet…" },
    { "role": "user", "content": "Draft the requirement." }
] }
```
- `messages`: 1–40 items, alternating, first and last `role: "user"`; `content` is a plain string, 1–20 000 chars. No other fields, no content blocks (the browser can't inject `tool_use` or `system`). History lives in the browser's `sessionStorage`.

Response `200`, `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-store`, `X-Request-Id`. Errors found **before** the stream starts (auth, rate limit, body, unknown agent, missing key) are normal JSON errors (§2.4). After that, everything is an SSE event:
```
event: <type>
data: <one line of JSON>

```
| `event` | `data` | Notes |
|---|---|---|
| `text` | `{ "delta": "…" }` | append to the current assistant message |
| `tool_use` | `{ "name": "read_repo_file", "summary": "data/rules/jp.json", "ok": true }` | sent after the server ran a tool; `summary` is server-made (a path, or `"3 files"`), never raw tool input |
| `proposal` | `{ "proposalId": "prp_…", "files": 2, "message": "rules(jp): add gelatin BSE requirement" }` | the UI shows a "Review proposal" link → `GET /api/proposals/:id` |
| `error` | `{ "error": "upstream_error", "requestId": "…" }` | terminal; codes from §2.4 |
| `done` | `{ "stopReason": "end_turn", "usage": { "inputTokens": 0, "outputTokens": 0, "cacheReadInputTokens": 0, "cacheCreationInputTokens": 0 }, "requestId": "…" }` | terminal |

- Exactly one terminal event (`done` or `error`), then the stream closes. `stopReason` ∈ `end_turn | max_tokens | tool_limit | refusal`.
- Lines starting with `:` are keep-alive comments (`: ping`); clients ignore them.
- The client's Stop button aborts the fetch; the function passes `req.signal` to the upstream fetch so Claude stops too.
- Server behaviour (informative; owner B3): one Messages API stream per Claude call; system = agent body + skills + knowledge as one text block with `cache_control: { type: "ephemeral" }`; tools `read_repo_file` and `propose_changes` (L-9, §4.11) with `tool_choice` `auto` (forced tool choice is rejected by the current models); at most **4 tool iterations** per request, then `stopReason: "tool_limit"`; within one request, assistant `content` (including `thinking` blocks) is passed back unchanged when the loop continues; the browser never sees Claude's raw stream. Audit `chat.start` and `chat.end` (§6.3).

### 4.5 `POST /api/agents/:name/jobs` (console)
Headers: optional `Idempotency-Key` (1–64 chars, `^[A-Za-z0-9_-]+$`). Request (cap 32 KB):
```json
{ "task": "Check the JP rule pack for gelatin and propose missing requirements." }
```
`task`: 1–8000 chars.

`201` (new job) or `200` (same `Idempotency-Key` from the same user within 24 h; returns the existing job):
```json
{ "jobId": "job_01JF0000000000000000000000", "status": "queued", "step": 0 }
```

### 4.6 `POST /api/jobs/:id/step` (console)
Request (cap 1 KB):
```json
{ "expectStep": 3 }
```
or, to cancel without a Claude call:
```json
{ "expectStep": 3, "cancel": true }
```
- `expectStep`: integer 0–20, the job's `step` as the client last saw it. `cancel`: optional `true`.
- Any super_admin may step any job; the lock stops two tabs or people from stepping at once.
- Every step re-runs `requireConsole` (token + fresh role + aal), so a demoted admin's job stops on the next step.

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
- `status` ∈ `running | waiting_approval | done | failed | cancelled`. `done` is `false` only when `status` is `running`.
- `waiting_approval` always has `proposalId`; the client stops looping and opens the proposal.
- `events` are only the events this step added; `seq` continues the job's sequence.
- The step that reaches 20 steps or the token budget returns `status: "failed"` with an event `{ "type": "error", "text": "budget_exhausted" }`.
- Errors: `step_mismatch` (with `currentStep`), `job_busy` (`Retry-After`), `job_finished`, plus the common ones.
- Client loop: call again immediately while `status === "running"`; on `job_busy`/`429`/`502`/`504` back off (1 s, 2 s, 4 s, max 3 tries); on `visibilitychange` → visible, `GET /api/jobs/:id` then resume.
- Server algorithm: [knowledge/software-architect/examples/03-step-endpoint-contract/CONTRACT.md](../knowledge/software-architect/examples/03-step-endpoint-contract/CONTRACT.md) (strong-consistency read with ETag, lock with `onlyIfNew`, one bounded Claude call, save with `onlyIfMatch`, release in `finally`). Keep each step well under 10 s (ADR-002, `netlify-functions` skill).

### 4.7 `GET /api/jobs/:id?after=<seq>` (console)
`after`: optional integer ≥ -1 (default -1 = from the start). Returns at most 200 events after it.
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
    "createdBy": { "userId": "5d0c1c3e-…", "role": "super_admin" },
    "proposalId": "prp_01JF0000000000000000000000",
    "budget": { "stepsLeft": 15, "tokensLeft": 140000 }
  },
  "events": [ { "seq": 9, "type": "proposal", "at": "…", "text": "Proposed 1 file", "proposalId": "prp_…" } ],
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
    "rationale": "MHLW notice … (source URL)",
    "status": "pending",
    "contentHash": "3f2a…64 hex…",
    "createdAt": "2026-12-12T15:04:30.000Z",
    "expiresAt": "2026-12-13T15:04:30.000Z",
    "createdBy": { "userId": "5d0c1c3e-…", "role": "super_admin" },
    "files": [
      {
        "path": "data/rules/jp.json",
        "action": "update",
        "bytes": 18211,
        "allowed": true,
        "kind": "content",
        "diff": { "unified": "--- a/data/rules/jp.json\n+++ b/data/rules/jp.json\n@@ -40,6 +40,14 @@\n …", "added": 8, "removed": 0, "truncated": false }
      }
    ],
    "redFlags": [],
    "approvedBy": null,
    "commitSha": null,
    "commitUrl": null,
    "rejectedBy": null,
    "rejectReason": null
  }
}
```
- `diff` is generated **server-side** at proposal time from the base file at `baseCommit` and the stored content (never from the model). The UI renders it with `textContent` and `+`/`−` markers. `diff.unified` is capped at 200 KB (`truncated: true` beyond).
- `kind`: `executable` for `src/**` and `public/**`, `content` for `data/**`, `docs/**`, `tests/**` ([07 §7](07-agent-console-security.md)).
- `redFlags`: `[{ "path": "src/x.js", "rule": "external_script" }]`, `rule` ∈ `external_script | eval | foreign_fetch | base64_blob | secret_like`.
- `allowed` is the allow-list verdict recomputed on every GET.
- The response does **not** include the full new file contents (only the diff).
- The Approve dialog text: "Commit N files to main in `<repo>` and redeploy the live site."

### 4.9 `POST /api/proposals/:id/approve` (approve)
Request (cap 1 KB):
```json
{ "contentHash": "3f2a…64 hex…", "confirmRedFlags": true }
```
`contentHash` required (`^[0-9a-f]{64}$`); `confirmRedFlags` required as `true` when the proposal has red flags, otherwise optional.

Server order (stop at the first failure):
1. Method, Origin, content type (§2.3).
2. `requireUser(req, { forceGetUser: true })` → `401`.
3. `requireRole(user, ["super_admin"], { aal: "aal2", strictAal: true })` → `403 forbidden_role` / `mfa_required`. The role is read fresh; `REQUIRE_AAL2=false` does **not** apply here.
4. Context gate (L-12): allowed if `CONTEXT === "production"`, or if `CONTEXT !== "production"` **and** `ALLOW_TEST_APPROVE === "1"` **and** `GITHUB_API_URL` is set. Else `403 forbidden_context`.
5. Rate limit `approve` → `429`. Body schema → `400`.
6. Load the proposal (strong) → `404`; `status === "pending"` → else `409 proposal_not_pending`; `now < expiresAt` → else `409 proposal_expired`.
7. Recompute `contentHash` from the stored files (§6.2); it must equal the stored hash **and** the body's → else `409 hash_mismatch`.
8. Re-check every path against the allow-list and the limits ([07 §4](07-agent-console-security.md)) → `422 path_not_allowed` / `validation_failed`.
9. Red flags present and no `confirmRedFlags: true` → `422 confirmation_required`.
10. Take the commit lock (`onlyIfNew`, 60 s TTL) → else `409 commit_busy`.
11. GitHub (Git Database API, [09 Option B](09-github-commits.md)): read `main` HEAD. If HEAD ≠ `baseCommit` and any touched file's blob differs from its `beforeSha` (or a `create` path now exists) → mark `stale`, audit, `409 stale`. Otherwise build one tree on HEAD, one commit, `PATCH` the ref with `force: false`. A `422` on the ref update → re-run step 11 once, then `409 stale`.
12. Mark `committed` with `commitSha`, `approvedBy`; audit `proposal.commit`; release the lock in `finally`.

Commit message:
```
<message>

Agent: <agent name>
Proposal: <prp id>
Approved-by: supabase-user <uuid>
```

`200`:
```json
{ "proposalId": "prp_…", "status": "committed", "commitSha": "…40 hex…", "commitUrl": "https://github.com/jfoltz34/Finalizationinator/commit/…", "files": 1 }
```
GitHub `401` → `502 github_auth_failed`; other GitHub errors → `502 upstream_error` and the proposal becomes `failed` only if the ref update was attempted and failed for a reason other than 422.

### 4.10 `POST /api/proposals/:id/reject` (console)
Request (cap 2 KB): `{ "reason": "Wrong source." }`, `reason` optional, ≤ 500 chars.
`200`: `{ "proposalId": "prp_…", "status": "rejected" }`. Not `pending` → `409 proposal_not_pending`. Audit `proposal.reject`.

### 4.11 Agent tools (server-side only, L-9)
| Tool | Input (strict JSON Schema, `additionalProperties: false`) | Result to the model |
|---|---|---|
| `read_repo_file` | `{ "path": string ≤ 200 }` | file text (≤ 200 KB) at `main` HEAD, wrapped as data, or an error string. Read allow-list = the write allow-list plus `.claude/agents/**` (read-only); denied paths and `.env*` always refused |
| `propose_changes` | `{ "files": [{ "path": string ≤ 200, "content": string ≤ 204800 }] (1–10), "message": string 5–200, no newline, "rationale": string 10–5000 }` | `{ "proposalId": "prp_…" }` or an error code (`path_not_allowed`, `validation_failed`) |

- `propose_changes` decides `action` itself: `update` if the path exists at `baseCommit` (and records its blob SHA as `beforeSha`), else `create`. **Deletes are not supported** in v1.
- Paths are checked against the allow-list at proposal time **and** at approve time.

### 4.12 `GET /api/audit?limit=50&before=<cursor>` (console)
`limit` 1–200 (default 50). `before`: the `nextCursor` from a previous page.
```json
{ "events": [ { "id": "…", "at": "…", "type": "proposal.commit", "actor": { "userId": "…", "role": "super_admin", "aal": "aal2" }, "outcome": "ok", "proposalId": "prp_…", "commitSha": "…", "requestId": "…" } ], "nextCursor": "…" }
```
Newest first. `nextCursor` is `null` on the last page. Shape in §6.3.

---

## 5. Auth helpers: `netlify/functions/_lib/auth.mts` (owner B2)

Every function imports from this file. B3 and C1 code against these exact signatures (and stub them in tests until B2's file exists).

```ts
export type Role = "user" | "super_admin";
export type Aal = "aal1" | "aal2";

export class HttpError extends Error {
  constructor(
    public status: number,              // 400..599
    public code: string,                // an error code from docs/13 §2.4
    public headers: Record<string, string> = {}, // e.g. { "Retry-After": "30" }
    public extra: { currentStep?: number; path?: string } = {},
  ) { super(code); }
}

export interface AuthUser {
  userId: string;        // JWT sub (UUID)
  email?: string;        // from verified claims or getUser; may be absent
  aal: Aal;              // from the verified token's "aal" claim
  token: string;         // the raw access token, only for calls to Supabase as this user
}

/** 401 HttpError("unauthenticated") on a missing/bad/expired token; 503 "auth_unavailable" if Supabase can't be reached. */
export function requireUser(req: Request, opts?: { forceGetUser?: boolean }): Promise<AuthUser>;

/** Reads profiles.role live. 403 "forbidden_role" if not in roles; 403 "mfa_required" if opts.aal === "aal2" and user.aal !== "aal2"
 *  (unless REQUIRE_AAL2 === "false" and !opts.strictAal, in which case it returns breakGlass: true). */
export function requireRole(
  user: AuthUser,
  roles: Role[],
  opts?: { aal?: "aal2"; strictAal?: boolean },
): Promise<{ role: Role; breakGlass: boolean }>;

/** requireUser + requireRole(user, ["super_admin"], { aal: "aal2" }). Writes the console.break_glass audit event itself when breakGlass is true. */
export function requireConsole(req: Request): Promise<{ user: AuthUser; role: Role; breakGlass: boolean }>;

/** Error body per docs/13 §2.4. HttpError → its status/code/headers/extra; anything else → 500 "internal". Never includes err.message or a stack. */
export function toResponse(err: unknown, requestId: string): Response;
```

`requireUser` rules (ADR-006):
- Header must be exactly `Authorization: Bearer <token>`; the token ≤ 4096 chars with three dot-separated parts.
- Mode `SUPABASE_JWT_VERIFY` (`auto` default):
  - `jwks`: `jose` `createRemoteJWKSet(new URL(`${SUPABASE_URL}/auth/v1/.well-known/jwks.json`))` (module scope, cache ≤ 10 min, fetch timeout 3 s), `jwtVerify(token, jwks, { algorithms: ["ES256", "RS256"], issuer: `${SUPABASE_URL}/auth/v1`, audience: "authenticated", clockTolerance: 5 })`. Also requires `sub` (UUID) and claim `role === "authenticated"`.
  - `getuser`: `GET ${SUPABASE_URL}/auth/v1/user` with `apikey: SUPABASE_PUBLISHABLE_KEY` and `Authorization: Bearer <token>`, timeout 5 s. `200` = valid. Then read `sub`, `aal`, `exp` from the token payload (base64url-decoded; the server has just vouched for it) and require `sub === response.id`.
  - `auto`: `jwks` if the JWKS has at least one ES256/RS256 key **and** the token header's `alg` is ES256 or RS256; otherwise `getuser`.
  - `forceGetUser: true` runs the getUser call **in addition** to the mode's check (Approve).
- Missing `aal` claim is treated as `aal1`.
- Never logs the token. Never trusts `user_metadata` or `app_metadata`.

`requireRole` rules (ADR-005):
- `GET ${SUPABASE_URL}/rest/v1/profiles?id=eq.<userId>&select=role` with `apikey: SUPABASE_PUBLISHABLE_KEY`, `Authorization: Bearer <user.token>`, `Accept: application/json`, timeout 3 s. RLS returns only the caller's row.
- `[]` (no row) → role `user`. Network error or non-200 → `503 auth_unavailable`. Never cached.
- Role check first (`forbidden_role`), then AAL (`mfa_required`).

`me.mts` uses `requireUser` + `requireRole(user, ["user", "super_admin"])` and returns §4.2.

---

## 6. Stored records (Netlify Blobs)

All keys start with the deploy context: `ctx = CONTEXT || "dev"` ([07 §4a](07-agent-console-security.md), L-12). Stores that hold state use `consistency: "strong"`.

| Store | Key | Value |
|---|---|---|
| `jobs` | `<ctx>/<jobId>` | job record (§6.1) |
| `jobs` | `<ctx>/lock/<jobId>` | `{ "until": "<ISO>" }` (60 s TTL) |
| `jobs` | `<ctx>/idem/<userId>/<Idempotency-Key>` | `{ "jobId": "…", "at": "<ISO>" }` (24 h) |
| `proposals` | `<ctx>/<prpId>` | proposal record (§6.2) |
| `proposals` | `<ctx>/lock/commit` | `{ "until": "<ISO>" }` (60 s TTL) |
| `audit` | `<ctx>/<13-digit (9999999999999 − epoch ms)>-<8 random hex>` | audit event (§6.3); newest sorts first |
| `ratelimit` | `<ctx>/<bucket>/<userId or ip>/<window start epoch s>` | `{ "count": n }` |

### 6.1 Job record
```json
{
  "id": "job_…", "agent": "regulatory-affairs-specialist", "model": "sonnet",
  "task": "…", "status": "queued",
  "step": 0, "maxSteps": 20, "tokenBudget": 160000, "tokensUsed": 0,
  "createdAt": "…", "updatedAt": "…",
  "createdBy": { "userId": "…", "role": "super_admin" },
  "messages": [],
  "events": [],
  "nextSeq": 0,
  "proposalId": null,
  "error": null
}
```
- `status` ∈ `queued | running | waiting_approval | done | failed | cancelled` (new jobs are `queued`; the first step makes them `running`).
- `messages` is the Claude conversation (server-only). `events` keeps the last 200 events: `{ seq, type, at, text?, tool?, ok?, proposalId? }`, `type` ∈ `text | tool_use | proposal | error | budget`.
- `error`: `null` or an error code string.

### 6.2 Proposal record (extends [06 §4](06-agent-console.md))
```json
{
  "id": "prp_…", "agent": "…", "source": "chat", "jobId": null,
  "repo": "jfoltz34/Finalizationinator", "branch": "main", "baseCommit": "…40 hex…",
  "message": "…", "rationale": "…",
  "changes": [ { "path": "data/rules/jp.json", "action": "update", "content": "…full new file…", "beforeSha": "…40 hex…", "bytes": 18211 } ],
  "diff": [ { "path": "data/rules/jp.json", "unified": "…", "added": 8, "removed": 0, "truncated": false } ],
  "redFlags": [],
  "contentHash": "…64 hex…",
  "status": "pending",
  "createdAt": "…", "expiresAt": "…",
  "createdBy": { "userId": "…", "role": "super_admin" },
  "approvedBy": null,
  "rejectedBy": null, "rejectReason": null,
  "commitSha": null, "staleAt": null, "failure": null
}
```
- `source` ∈ `chat | job`; `jobId` is `null` for chat proposals.
- `status` ∈ `pending | committed | rejected | stale | failed` (`approved` from docs/06 is not stored: approval and commit happen in one request).
- `approvedBy` / `rejectedBy`: `null` or `{ "userId": "…", "role": "super_admin", "aal": "aal2", "at": "<ISO>" }`.
- `diff` is written by the server (`_lib/diff.mts`) when the proposal is created; the model never supplies it.
- **`contentHash`** = lowercase hex SHA-256 of the UTF-8 string `JSON.stringify(changes.map(c => [c.path, c.action, c.content]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))`. Computed at creation, shown to the UI in §4.8, sent back on Approve, and recomputed from `changes` at approve time.

### 6.3 Audit event
```json
{
  "id": "<the key without ctx/>",
  "at": "2026-12-12T15:05:00.000Z",
  "context": "production",
  "type": "proposal.commit",
  "actor": { "userId": "…", "role": "super_admin", "aal": "aal2" },
  "outcome": "ok",
  "code": null,
  "agent": "regulatory-affairs-specialist",
  "model": "sonnet",
  "jobId": null,
  "proposalId": "prp_…",
  "contentHash": "…",
  "commitSha": "…",
  "usage": null,
  "requestId": "…"
}
```
- `type` ∈ `auth.denied` (401/403 on a console route), `console.break_glass`, `chat.start`, `chat.end`, `job.create`, `job.end`, `proposal.create`, `proposal.commit`, `proposal.reject`, `proposal.stale`, `proposal.fail`, `ratelimit.hit`.
- `outcome` ∈ `ok | denied | error`; `code` is the error code when not `ok`.
- `actor` is `null` when the request had no valid token. Fields that don't apply are `null`.
- **No email, IP address, token, prompt text or file content** in audit events (user ids only, B-8).
- `usage`: `null` or `{ "inputTokens", "outputTokens", "cacheReadInputTokens", "cacheCreationInputTokens" }`.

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
Plus a code check: no two entries share a `url`. `official: true` means the publisher is the authority itself (a regulator, the API owner, the vendor's own docs).

---

## 8. Environment variables

Set in Netlify (Site configuration → Environment variables). Secrets are Functions scope only and never `VITE_`-prefixed ([04](04-netlify-architecture.md), ADR-006).

| Name | Scope | Required | Default | Production value | Test value (L-7) |
|---|---|---|---|---|---|
| `VITE_SUPABASE_URL` | Builds (inlined into the browser bundle; also feeds the CSP, L-8) | yes | — | `https://hifazyjrnbhkchlrzyqq.supabase.co` | `http://localhost:54321` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Builds (inlined; public by design, value not committed) | yes | — | the project's publishable key (`sb_publishable_…`) | `sb_publishable_TEST_ONLY` |
| `SUPABASE_URL` | Functions | yes | — | same project URL | `http://localhost:54321` |
| `SUPABASE_PUBLISHABLE_KEY` | Functions | yes | — | same publishable key | `sb_publishable_TEST_ONLY` |
| `SUPABASE_JWT_VERIFY` | Functions | no | `auto` | `auto` (D1) | per test |
| `REQUIRE_AAL2` | Functions | no | `true` | `true`; `false` only as audited break-glass (never unlocks Approve) | per test |
| `ANTHROPIC_API_KEY` | Functions, secret | yes for chat/jobs | — | the key (set a Claude Console spend limit first, D11) | `test-anthropic-key` |
| `ANTHROPIC_BASE_URL` | Functions | no | `https://api.anthropic.com` | **unset** (ignored when `CONTEXT === "production"`) | `http://localhost:54322` |
| `GITHUB_TOKEN` | Functions, secret, production context only | yes for Approve and `read_repo_file` | — | fine-grained PAT (ADR-003) | `test-github-token` |
| `GITHUB_REPO` | Functions | no | `jfoltz34/Finalizationinator` | `jfoltz34/Finalizationinator` (D9) | `test-owner/test-repo` |
| `GITHUB_API_URL` | Functions | no | `https://api.github.com` | **unset** (ignored when `CONTEXT === "production"`) | `http://localhost:54323` |
| `ALLOW_TEST_APPROVE` | Functions | no | unset | **never set** | `1` |
| `CONTEXT`, `URL`, `DEPLOY_PRIME_URL`, `COMMIT_REF` | set by Netlify | — | — | Netlify's values | `CONTEXT=dev`, `URL=http://localhost:8888` |

Never set, store or read: the Supabase secret key (`sb_secret_…`), the `service_role` key, the Supabase JWT secret (ADR-006); the retired `APP_PASSWORD_HASH` and `SESSION_SECRET` (ADR-004; delete them from Netlify if present). `OPENFDA_API_KEY` and `DATAWEB_TOKEN` (docs/02) belong to the data-API proxies, which are not part of this build.

Local ports: app 8888, Supabase mock 54321, Anthropic mock 54322, GitHub mock 54323. Tests never call the real GitHub repo or `api.anthropic.com`.

---

## 9. Changing this contract
- Additive changes (a new optional field, a new event type that clients may ignore) need a note here and a NEEDS line to the consumers.
- Breaking changes (renamed fields, new required fields, changed auth level) need the orchestrator's go-ahead, a version bump at the top of this file, and updates to B2/B3/C1 code, the front end and the tests in the same change.
- Changes to auth levels, error leakage, the Approve order or env var handling need `security-expert` review.
