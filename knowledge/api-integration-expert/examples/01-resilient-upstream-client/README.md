# Example 01: resilient upstream client

**Goal:** one small GET client that every data proxy (`/api/ecfr`, `/api/fda`, `/api/hts`, `/api/trade`) uses, so timeouts, retries and caching are done once and correctly.

**Files:** `upstream-client.mjs` (`createClient`, `cacheKey`, `parseRetryAfter`, `UpstreamError`), `upstream-client.test.mjs` (node:test against a local `node:http` mock).

**Why it's good:**
- `AbortSignal.timeout` per attempt; at most one retry, only for network errors, 429 and 5xx, waiting for `Retry-After` when given. 4xx validation errors are never retried.
- Returns `{ data, fetchedAt, source }`, so every value shown in a document pack can cite its origin ([docs/02](../../docs/02-openfda-auth-paging-responses.md), project skill `http-integration-patterns`).
- The cache key strips `api_key`, so a key never ends up in a Blobs key or a source link.
- Typed errors (`timeout`, `unavailable`, `rejected`, `format`) without leaking upstream bodies; `acceptStatuses` lets openFDA treat 404 as "no matches".

**Verified:** `node --test upstream-client.test.mjs` on Node 22.23.5 gave `# pass 8`, `# fail 0` (re-run by the orchestrator 2026-12-12).
