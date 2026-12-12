# 02: Netlify Blobs job store, prefix listing and lock key (local BlobsServer)

**Goal.** Exercise the Blobs API the way the step loop will: strong-consistency `jobs` store, idempotent create, append-only event keys listed by prefix, and a lock key with an expiry, all against the official local `BlobsServer`.

**Files**
- `job-store.mjs`: `createJob` (`onlyIfNew`), `getJob`, `appendEvent` (one key per event, zero-padded sequence), `listEvents` (`list({prefix})`), `acquireLock` / `releaseLock` (create-if-absent; expired lock taken over with `onlyIfMatch(etag)`).
- `job-store.test.mjs`: 7 tests; starts `BlobsServer` (`@netlify/blobs/server`) on a temp dir and builds the store with `consistency: "strong"`, `edgeURL` and `uncachedEdgeURL`.

**Why this is good** (note 02, skills `netlify-blobs`, `long-running-jobs`): no read-modify-write on a shared blob; locks use the only primitives Blobs offers (`onlyIfNew`, `onlyIfMatch`); store injected so it runs in tests; shows the `uncachedEdgeURL` requirement that strong consistency has outside the Netlify runtime.

**Known limit, found by running it.** A first version asserted that two concurrent takeovers of an expired lock yield exactly one winner. It failed (2 winners) because the local `BlobsServer` checks the condition and writes in separate async steps (`dist/server.js` `put`). The test was changed to sequential checks. Production race-safety is not provable here; see note 02 and gap G6. Treat the lock as best effort and keep steps repeat-safe.

**Verified:** `npm i && npm test` in a clean copy: `# tests 7 # pass 7 # fail 0`. Uses `@netlify/blobs` 11.1.13; no network except localhost.
