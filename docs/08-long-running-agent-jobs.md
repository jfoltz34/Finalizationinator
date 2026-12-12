# 08 — Long agent jobs within Netlify's time limits (step loop)

A chat turn fits in one streaming function call. A **task** (read rule packs, compare them, draft a change) can take minutes, which is longer than a synchronous function may run. Exact limit: `FUNCTION_TIME_LIMIT_MS`, default 26000 ms **[verify the Free-plan limit; `@netlify/functions` says 30 s, older notes 10 s or 26 s]**. The owner sets the real value after the first deploy (Rowan decision, C1).

**Binding:** [ADR-002](decisions.md) (Netlify Free, no paid features) and the contract in [docs/13 §4.5-4.7, §6.1](13-app-contract.md). Security controls: [docs/07](07-agent-console-security.md) SEC-AI-01..06, SEC-RL-02/03. Implementation (owner `agent-console-engineer`, C1): `netlify/functions/jobs-create.mts`, `job-step.mts`, `job-get.mts`, the job store in `netlify/functions/_lib/proposals.mts`.

## 1. The step loop (the only runner)
Background functions may not be available on Netlify Free **[verify]**, so the browser drives the job one step at a time:

```
Browser                                   Functions                                  Blobs "jobs" (strong)
POST /api/agents/:name/jobs {task} ──────▶ console gate, `jobs` limit, cap 3 active ─▶ ${ctx}:job/<id> {queued, step 0}
  ◀── 201 {jobId, status:"queued", step:0}
loop:
POST /api/jobs/:id/step {expectStep:n} ──▶ console gate again (token + FRESH role + aal)
                                           strong read; finished? step ≠ n? (cheap pre-check)
                                           lock ${ctx}:lock/<id> (onlyIfNew, 60 s TTL)
                                           strong RE-read + etag under the lock; finished? step ≠ n? again
                                           ONE Claude call (deadline) + its tool calls
                                           save with onlyIfMatch(etag); release lock ──▶ job {step n+1, events…}
  ◀── 200 {step, status, done, events (this step only), budget}
  while status == "running": call again at once
```

- **One step = at most one Claude call** plus the tools it asks for (`read_repo_file`, `propose_changes`; docs/13 §4.11). The call uses the agent's L-4 model, the same cached system prompt and tool list as chat, `tool_choice: auto`, `output_config.effort: "medium"`, `max_tokens` = min(8192, tokens left). No sampling parameters are ever sent.
- **Deadline:** each step takes `t0` at handler entry and aborts the Claude call at `FUNCTION_TIME_LIMIT_MS − 1500 ms − elapsed` (at least 1 s; `_lib/http.mts deadlineSignal`). A timed-out or failed call returns `504 upstream_timeout` / `502 upstream_error` and **leaves the job unchanged** (same `step`), so the client simply retries with the same `expectStep`.
- **Statuses** (docs/13 §6.1): `queued → running → waiting_approval | done | failed | cancelled`.
  - `end_turn` (or `max_tokens`, `refusal`) → `done`.
  - A stored proposal → `waiting_approval` with `proposalId`; the client stops and opens the review screen. Approve is a separate, human step ([06](06-agent-console.md), docs/13 §4.9).
  - `{expectStep, cancel: true}` → `cancelled`, no Claude call.
- **Budgets** (SEC-AI-06): at most 20 steps and 160 000 tokens per job. Tokens counted = input + cache-write + output (cache reads are excluded: they re-read the same prompt prefix at a tenth of the price; `knowledge/agent-console-engineer/docs/07-prompt-caching.md`). The step that reaches either limit, or a step started with none left, ends the job `failed` with the event `{type:"error", text:"budget_exhausted"}`.
- **Events:** `{seq, type, at, text?, tool?, ok?, error?, proposalId?}`, type ∈ `text | tool_use | proposal | error | budget`; the record keeps the last 200; `seq` keeps counting. Tool events carry a server-made summary (a path or "N files"), never file contents. A failed tool call (`ok:false`) also carries `error`: the first error code only (`^[a-z_]{1,40}$`, for example `invalid_message`, `path_not_allowed`, `invalid_path`, `github_auth_failed`, `too_large`, `no_change`), which the UI maps to a plain sentence (D3 #4). The chat SSE `tool_use` event carries the same field.
- **Proposals over the diff cap (D27):** if any file's diff is cut at 200 KB, the tool result tells the model `truncated: true`, `GET /api/proposals/:id` returns `truncated: true`, and Approve answers `422 diff_truncated` before the lease (status untouched, no `approve_attempt`). `GET /api/jobs/:id?after=<seq>` returns the job summary and up to 200 events after `seq`; the Claude message history (`messages`) is never returned.
- **State size:** the job record is capped at 4 MB; beyond that the job fails with `state_too_large` instead of growing.

## 2. Concurrency and safety
| Risk | Control |
|---|---|
| Double tap / network retry re-runs a step | `expectStep` must equal `job.step` → else `409 step_mismatch` with `currentStep` |
| A step finishes between another request's pre-check and its lock | the job is **re-read under the lock** (its etag guards the save) and checked again before any Claude call (D5-1) → `409 job_finished` / `step_mismatch`; no second Claude call, no duplicate proposal |
| Two tabs step the same job | per-job lock `${ctx}:lock/<id>` (`onlyIfNew`, 60 s TTL; an expired lock from a crashed step is taken over with `onlyIfMatch`) → `409 job_busy` + `Retry-After`. Release overwrites our own value with an expired one, conditional on the etag just read (`@netlify/blobs` 11.1.13 has no conditional delete), so a release never frees a lock someone else took over (Q-5) |
| A write lost between read and save | the save is `onlyIfMatch(etag)` → `409 job_busy`; nothing is reported as done |
| A demoted admin keeps stepping an old job | `requireConsole` runs on **every** step: token, fresh `profiles.role`, `aal2` |
| Flooding | `jobs` 10/h and `step` 240/h per user; at most 3 `queued`/`running` jobs across all users (jobs idle for over an hour stop counting) → `429` |
| Double "start job" | optional `Idempotency-Key` (1-64 `[A-Za-z0-9_-]`): the same user and key within 24 h returns the existing job with `200`, even when the cap is full. The global cap is checked **before** the key is claimed, so a `429` never burns the key (D5-2). A key claimed by a request that never stored its job is re-pointed at the new job with a conditional write; losing that race → `409 job_busy` |
| Who may step a job | **D26:** jobs are shared among `super_admin`s. Any super_admin at aal2 may step, read or cancel any job; there is no `createdBy` check (the record keeps `createdBy` for the audit trail) |
| Preview deploys spending on the real key | jobs-create and job-step answer `503 config_error` outside production unless `ANTHROPIC_BASE_URL` is a loopback test override (SEC-ENV-03) |

**[verify] atomicity:** the local `@netlify/blobs` test server does not make `onlyIfNew`/`onlyIfMatch` atomic under concurrency: two truly parallel steps can both pass the lock. The tests therefore assert that the job still advances exactly one step with one history. Confirm on the live Blobs service before relying on the lock for cost control; the step budget and spend cap (SEC-RL-03) bound the damage either way.

## 3. Client loop (frontend-engineer)
- Call `step` again at once while `status === "running"`.
- On `job_busy`, `429`, `502` or `504`: back off 1 s, 2 s, 4 s (max 3 tries), honouring `Retry-After`.
- On `step_mismatch`: `GET /api/jobs/:id`, resync `step`, continue.
- On `visibilitychange` → visible: `GET /api/jobs/:id?after=<last seq>` and resume. If the phone sleeps, the job simply pauses; nothing runs server-side between steps.
- Stop on `waiting_approval` (open the proposal), `done`, `failed`, `cancelled`.

## 4. Not used (and why)
- **Background functions** (15 min) would allow a server-side loop, but may need a paid plan **[verify]** and add a second, internally signed entry point. Not used under ADR-002.
- **One long streaming connection:** still bound by the function limit, and phones drop connections when the screen locks.
- **Message Batches API:** fits large non-interactive runs (re-verify all rule packs overnight) and would need a scheduled function to collect results; a candidate for later, not part of v1.
- **Audit list pagination and retention (D5-3, deferred):** `GET /api/audit` lists every key in the context and sorts them on each call, and audit events are kept indefinitely. Fine at QA-team volume; an index key and a retention rule are a later task.
- **Cleanup:** job records are small and keyed by ULID; a scheduled cleanup of jobs older than 30 days is a later task (audit events are kept).
