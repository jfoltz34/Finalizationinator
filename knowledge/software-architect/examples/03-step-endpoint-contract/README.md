# Example 03: contract for `POST /api/jobs/:id/step`

**Goal:** the Free-plan step loop (ADR-002, docs/08) depends on one endpoint. This is its full contract, with schemas and a reference handler that tests prove.

**Files:** `CONTRACT.md` (request, responses, error table, the order of server steps, choices with sources); `schemas/` (request, response, error envelope); `fixtures/` (sample request and responses); `step-handler.mjs` (reference handler, with Claude injected as a fake); `memory-store.mjs` (in-memory stand-in for Blobs with `onlyIfNew`/`onlyIfMatch`); `step.test.mjs`.

**Why it's good** ([docs/04](../../docs/04-fetch-timeouts-and-http-status.md)):
- `expectStep` makes retries safe. A stale client gets `409 step_mismatch` instead of running a step twice.
- A lock with `onlyIfNew`, then a **re-load under the lock**, and a job save with `onlyIfMatch` on that read's ETag. Two tabs can't both advance a job or both run the model, and a crashed step's lock expires.
- One error envelope with `requestId` and `retryable`. Messages never carry upstream bodies or secrets.
- 409 rather than 423 for a busy job, and 429 with `Retry-After` for rate limits, as the MDN status pages describe.
- The step budget (20) ends in `failed`, and `waiting_approval` always carries a `proposalId` (schema `if/then`).

**Run:** `npm install && npm test`

**Verified:** `# pass 11`, `# fail 0` (Node 22.23.5, 2026-12-12, E1). The two new tests (a step finished between the pre-check and the lock; never delete a lock we don't own) fail against the earlier read-then-lock handler, as the D5 review found. The binding contract moves to `docs/` once the lead accepts it.
