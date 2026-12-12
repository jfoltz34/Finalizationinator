---
name: rate-limiting-cost-control
description: Limit request rates and Claude spend for the console. Use when building login, chat, jobs or approve endpoints, or when usage or cost grows.
---
# Rate limiting and cost control

| Limit | Value (start) |
|-------|---------------|
| Auth failures (any gated route ending in 401) | 30 / 10 min per IP |
| Reads (`GET` console routes) | 300 / hour per user |
| Chat turns | 30 / hour per user |
| Agent jobs | 10 / hour per user; 3 concurrent globally |
| Job steps | 240 / hour per user; ≤ 20 per job; token budget per job |
| Approvals / rejections | 10 / 30 per hour per user |

- Subject = the verified user id (JWT `sub`) after `requireUser`; the IP only for unauthenticated failures. Sign-in itself is rate-limited by Supabase Auth, not by us. Values live in `_lib/ratelimit.mts` `LIMITS`.
- Implement with fixed-window counters in Blobs (strong consistency, keys prefixed with the deploy context): `rl:<kind>:<subject>:<window>`. Return 429 with `Retry-After`.
- Don't rely on Netlify's declarative rate-limit rules on the Free plan **[verify]** ([ADR-002](../../../docs/decisions.md)).
- Claude: bounded `max_tokens` per step, Console workspace **spend limit**, Haiku for cheap sub-tasks, prompt caching for system prompts.
- Watch Netlify Free usage (invocations, bandwidth): cache upstream calls, poll with backoff.
- Log usage per job (`usage.input_tokens/output_tokens`) to the audit store.
