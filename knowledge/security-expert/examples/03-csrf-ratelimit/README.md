# Example 03: CSRF/Origin gate and fixed-window rate limiter

**Goal:** protect state-changing Console endpoints (login, jobs, approve) from cross-site requests and floods.

**Files:** `guard.mjs` (`checkStateChanging`, `MemoryStore`, `hit`, `tooMany`, `LIMITS`), `guard.test.mjs`.

**Why it's good** (see [docs/02](../../docs/02-csrf-origin-and-rate-limits.md)):
- Defence in depth from the OWASP CSRF cheat sheet: POST only, `Content-Type: application/json` (blocks "simple" form or text/plain requests), `Origin` must equal the configured site origin (from `process.env.URL`, never the `Host` header), and `Sec-Fetch-Site` checked when present. All of this on top of the `SameSite=Strict` cookie.
- The rate limiter uses the subset of the `@netlify/blobs` v11 API it needs (`getWithMetadata` plus conditional `setJSON` with `onlyIfNew` / `onlyIfMatch`), so a lost race retries instead of under-counting. The in-memory store stands in for `getStore({ name: "ratelimit", consistency: "strong" })`.
- Returns 429 with `Retry-After`.

**Verified:** `node --test guard.test.mjs` on Node 22.23.5 gave `# pass 16`, `# fail 0` (re-run by the orchestrator 2026-12-12).

**Caveat:** netlify-engineer found that the local `BlobsServer` is not atomic under concurrent conditional writes. Treat counters and locks as best effort and test them on the real service **[verify]**.
