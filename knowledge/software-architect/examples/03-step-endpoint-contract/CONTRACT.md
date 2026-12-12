# Contract: `POST /api/jobs/:id/step` (draft v1.1, 2026-12-12: lock, then re-load and re-check)

Owner: `software-architect`. Builders: `agent-console-engineer` (function), `frontend-engineer` (loop). Reviewers: `security-expert`, `qa-engineer`.
Status: **draft example** for the knowledge folder; the binding version belongs in `docs/` once the lead accepts it.
Context: [docs/08](../../../../docs/08-long-running-agent-jobs.md) step loop, [ADR-002](../../../../docs/decisions.md) Free plan.

**In one line:** run exactly one bounded agent step (one Claude call plus its tool calls) for a job, only if the job is still at the step the client expects, and return the new events.

## Request

| Part | Value |
|---|---|
| Method / path | `POST /api/jobs/{jobId}/step`, `jobId` matches `^job_[0-9A-HJKMNP-TV-Z]{26}$` (ULID) |
| Headers | `Content-Type: application/json`; `Origin` must equal the site origin; session cookie (HttpOnly) |
| Body | `{ "expectStep": <integer 0..20> }`, schema [`schemas/step-request.schema.json`](schemas/step-request.schema.json), no other fields |

`expectStep` is the job's `step` counter as the client last saw it (0 for a new job). It makes the call **safe to repeat**: if the network drops after the server saved step N, the client's retry with `expectStep: N-1` gets `409 step_mismatch` instead of running the step again.

## Success: `200 OK`

Schema [`schemas/step-response.schema.json`](schemas/step-response.schema.json). Headers: `Content-Type: application/json`, `Cache-Control: no-store`.

```json
{ "jobId": "job_…", "step": 4, "status": "running", "done": false,
  "events": [{ "seq": 7, "type": "tool_call", "at": "2026-12-12T15:04:05.000Z", "tool": "read_repo_file", "text": "data/rules/jp.json" }],
  "budget": { "stepsLeft": 16, "tokensLeft": 151200 } }
```

- `status`: `running | waiting_approval | done | failed | cancelled`. `done` is `false` only when `status` is `running` (enforced by the schema's `if/then/else`).
- `waiting_approval` always carries `proposalId` (schema-enforced). The client stops looping and opens the proposal.
- `events` are only the events this step added; `seq` continues the job's sequence so the client can de-duplicate.
- The step that reaches the step budget (20, docs/08) returns `status: "failed"`, `stepsLeft: 0`.

## Errors

Every non-2xx body is the envelope in [`schemas/error.schema.json`](schemas/error.schema.json):

```json
{ "error": { "code": "job_busy", "message": "Another tab is running this job.", "requestId": "…", "retryable": true } }
```

`message` is short, human-readable and generic: never a stack trace, upstream body, env value or token. `requestId` is Netlify's `context.requestId`, so a user can quote it and an operator can find the log line.

| Status | `code` | `retryable` | When | Client does |
|---|---|---|---|---|
| 400 | `invalid_request` | no | body not JSON or fails the request schema | fix the client |
| 401 | `unauthenticated` | no | no or expired session | go to login |
| 403 | `forbidden_origin` | no | `Origin` is not the site | nothing (attack or misconfig) |
| 404 | `job_not_found` | no | bad id or no record | stop |
| 409 | `step_mismatch` | no | `job.step ≠ expectStep`; body has `currentStep` | `GET /api/jobs/:id`, resync, continue |
| 409 | `job_busy` | yes | another tab holds the job lock, or the job record changed during the step | wait `Retry-After` seconds, retry |
| 409 | `job_finished` | no | job is `waiting_approval/done/failed/cancelled` | stop, show result |
| 415 | `unsupported_media_type` | no | not `application/json` | fix the client |
| 429 | `rate_limited` | yes | per-user step limit (Blobs counter) | wait `Retry-After` |
| 502 | `upstream_error` | yes | Claude or a tool call failed | retry with backoff, max 3 |
| 504 | `upstream_timeout` | yes | `AbortSignal.timeout` fired inside the step | retry with backoff, max 3 |
| 500 | `internal` | yes | anything else | retry once, then show `requestId` |

Choices, with sources: `409` for the lock rather than `423 Locked`, because MDN notes 423 is WebDAV-specific and browsers treat it as a generic 400. `Retry-After` in delay-seconds form on 409/429 (MDN Retry-After). 429 for per-client limits rather than 503 (MDN 503 page). `budget_exhausted` is reserved in the code enum for a future token-cap refusal.

## Server algorithm (what makes it safe)

1. Origin, session, content type, body schema, job id format (cheap checks first, no Blobs or Claude call yet).
2. Pre-check (optional, saves a lock write for stale clients): `getWithMetadata("jobs/<id>", {type:"json"})` from a **strong-consistency** store; terminal → `job_finished`; `step ≠ expectStep` → `step_mismatch`. This read is **not** trusted for the save.
3. Lock: `setJSON("locks/<id>", {until, owner}, {onlyIfNew: true})` with a random `owner`. If not `modified`, read it; if `until` is past (a crashed step), take it over with `{onlyIfMatch: <lock etag>}`; otherwise `job_busy` + `Retry-After`.
4. **Under the lock, re-load the job (strong) and re-check** terminal status and `step === expectStep`; keep **this** read's `etag`. Another stepper may have finished between step 2 and step 3; without the re-check the second stepper runs the model and its tools (for example `propose_changes` creates a duplicate proposal) before its save fails.
5. One step with `AbortSignal.timeout(…)` inside the request deadline (docs/13 §4.6).
6. Save the job with `{onlyIfMatch: <etag from step 4>}`; if not `modified`, another writer won → `job_busy` (nothing returned as done).
7. Release the lock in `finally`, only if its `owner` is still ours; return 200.

Blobs calls and options are from the `@netlify/blobs` 11.1.13 type definitions (see [docs/05](../../docs/05-netlify-blobs.md)).

## Not covered / open

- Per-user rate limit and token cap checks are named but not implemented in the example.
- `store.delete(lockKey)` is unconditional (the Blobs types show no conditional delete), so release re-reads the lock and deletes it only when `owner` is ours. A small gap remains between that read and the delete; keep the step timeout well below the lock TTL (20 s vs 60 s here). **[verify]** whether Netlify adds conditional delete.
- Exact sync time limit on Free: **[verify]** (see [docs/04](../../docs/04-netlify-functions-platform.md)).
