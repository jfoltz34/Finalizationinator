---
name: netlify-blobs
description: Store and read app state in Netlify Blobs with the right consistency. Use when persisting cache entries, agent jobs, proposals, audit events or rate-limit counters.
---
# Netlify Blobs

```ts
import { getStore } from "@netlify/blobs";
const jobs = getStore({ name: "jobs", consistency: "strong" });
await jobs.setJSON(id, state);
const state = await jobs.get(id, { type: "json" });      // null if missing
const { blobs } = await jobs.list({ prefix: `${id}/events/` });
await jobs.delete(id);
```
Stores: `cache` (eventual OK), `jobs`, `proposals`, `ratelimit` (**strong**), `audit` (append-only: one key per event, `audit/<ISO-time>-<id>`).
- Default consistency is **eventual** (reads can lag up to ~60 s). Use strong for anything read right after a write.
- No transactions: avoid read-modify-write races by writing separate keys (events) and using a lock key with an expiry timestamp for exclusive sections (commit lock, job step lock).
- Keep values small and JSON. Store only what's needed; no secrets; chat content kept only as long as the job.
- **Blobs stores are site-wide, shared by every deploy context** (production, Deploy Previews, branch deploys). Prefix keys with the context (`${context.deploy.context}/…`) or use `getDeployStore()` for preview data, so previews can't read or write production jobs/proposals.
- Local tests: `import { BlobsServer } from "@netlify/blobs/server"`; outside the Netlify runtime, strong consistency needs `uncachedEdgeURL`.
- Lock keys are best effort (conditional writes `onlyIfNew`/`onlyIfMatch` help); keep job steps safe to repeat.
- Clean up old job data with a scheduled function (30 days).
