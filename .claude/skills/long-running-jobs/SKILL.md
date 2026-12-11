---
name: long-running-jobs
description: Run multi-step agent jobs within Netlify time limits using the Free-plan step loop. Use when building or changing agent jobs, polling, checkpoints or cancellation.
---
# Long-running agent jobs

Default (Netlify Free, [ADR-002](../../../docs/decisions.md); details in [08](../../../docs/08-long-running-agent-jobs.md)):
1. `POST /api/agents/:name/jobs` creates `jobs/<id>` in Blobs (strong) and returns `{jobId}`. Accept an `Idempotency-Key`.
2. The browser loops `POST /api/jobs/:id/step`. Each step: take the job lock → load state → **one** Claude call → run its tool calls → append events → save → release lock → return `{status, events, done}`.
3. Stop on `end_turn`, a proposal, an error, `cancelRequested`, or the budget (≤ 20 steps, token cap).
4. Each step must finish well inside the sync limit: bounded `max_tokens`, upstream timeouts, no long tool calls.
5. A crash mid-step leaves the last saved state; the next step retries. Steps are safe to repeat.
6. iOS sleeps the page: on `visibilitychange` → visible, resume stepping from Blobs.
7. If background functions are confirmed available, the same job API can run steps server-side (`-background`, 15 min, checkpoint and re-invoke). Keep the API unchanged.
