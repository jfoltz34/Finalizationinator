# 08 — Handling long agent jobs within Netlify's time limits

A chat turn fits in a streaming function. A **task** (agent calls eCFR, HTS, reads rule packs, drafts a document pack or a code change) can take minutes, which is longer than a synchronous function may run. Exact limits: see [04 §5](04-netlify-architecture.md) **[verify]**.

## Free plan: step loop (default, [ADR-002](decisions.md))
Background functions may not be available on Netlify Free **[verify]**, so the default runner needs none:
1. `POST /api/agents/:name/jobs` → creates `jobs/<id>` (task, messages = [], step = 0) in Blobs, returns `{jobId}`.
2. The browser calls `POST /api/jobs/:id/step` in a loop. Each call loads the state, makes **one** Claude call (bounded `max_tokens`, timeout well inside the sync limit), runs the returned tool calls, appends events, saves state and returns `{status, events, done}`.
3. It stops at `end_turn`, a proposal, an error, cancel, or the step/token budget (e.g. 20 steps).
4. A per-job lock key (strong consistency, 60 s TTL) stops two tabs from stepping the same job at once. A step that crashes leaves the last saved state, so the next call simply retries.
5. If the phone sleeps, the job pauses. Reopening the console resumes stepping from Blobs.

Cost: one function invocation per step, well within Free usage for a small QA team.

## Pattern if background functions are available: start → background run → poll
```
Browser                    /api/agents/:name/jobs (sync)          agent-run-background (≤15 min)        Blobs
  │ POST {task}  ───────────▶ auth, rate-limit, create job ─────────────────────────────────────────▶ jobs/<id> {queued}
  │                           fetch(/.netlify/functions/agent-run-background, {jobId, X-Internal-Sig})
  │ ◀──── 202 {jobId}         (background fn answers 202 at once)
  │                                                                  loop: Claude call → tools → append events ▶ jobs/<id>/events/<n>
  │ GET /api/jobs/<id> every 2 s (backoff to 5 s) ◀────────────────── status/progress/result ◀──────────── jobs/<id>
  │                                                                  on finish: proposal? ─────────────▶ proposals/<pid>
```
Details:
- **Trigger** the background function from the sync function with an **internal HMAC signature** header (`INTERNAL_SECRET`), and have the background function reject unsigned calls, because background functions have public URLs too.
- **Job record** `{id, agent, status: queued|running|waiting_approval|done|failed|cancelled, step, startedAt, deadline, usage, error, proposalId}` with **strong consistency**.
- **Progress events** are written as separate keys (`jobs/<id>/events/0007`) instead of rewriting one big array. That avoids lost updates. The poll endpoint returns events after a cursor.
- **Time budget:** the background function records `deadline = start + 14 min`. Before each Claude call it checks remaining time; if < 2 min, it saves a **checkpoint** (messages so far, step) and **re-invokes itself** with `{jobId, resume: true}` (max 3 continuations). That handles tasks longer than 15 min without losing work.
- **Each Claude call is bounded:** `max_tokens` sized for one step, request timeout ~120 s, SDK retries on 429/529.
- **Cancellation:** the UI sets `cancelRequested` in the job record; the loop checks it between steps.
- **Idempotency:** the start endpoint accepts an `Idempotency-Key` header (stored in Blobs) so a double-tap doesn't start two jobs.
- **Payload sizes:** pass only `jobId` to the background function; the task text is in Blobs. Background request bodies are small.
- **Cleanup:** a scheduled function deletes job data older than 30 days (keep audit events).
- **iOS:** polling stops when the PWA is backgrounded; on `visibilitychange` → visible, refetch the job. Results live in Blobs, so nothing is lost.

## Why not keep one long streaming connection?
Streaming functions are still bound by the function execution limit, and phones drop connections when the screen locks. Use streaming only for one interactive turn; use background jobs plus polling for anything with a tool loop.

## Alternatives if limits get in the way
- Anthropic **Message Batches API** for large, non-interactive runs (e.g. re-verify all 15 rule packs overnight): asynchronous, cheaper, results retrieved later by a scheduled function.
- Move the agent runner to a long-running worker (e.g. a container service) and keep Netlify for UI + gate. Only worth it if jobs regularly exceed 3 × 15 min.
