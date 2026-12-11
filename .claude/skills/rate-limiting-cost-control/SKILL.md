---
name: rate-limiting-cost-control
description: Limit request rates and Claude spend for the console. Use when building login, chat, jobs or approve endpoints, or when usage or cost grows.
---
# Rate limiting and cost control

| Limit | Value (start) |
|-------|---------------|
| Login attempts | 5 / 15 min per IP |
| Chat turns | 30 / hour per session |
| Agent jobs | 10 / hour per session; 3 concurrent globally |
| Job steps | ≤ 20 per job; token budget per job |
| Approvals | 10 / hour per session |

- Implement with fixed-window counters in Blobs `ratelimit` (strong consistency): key `rl:<kind>:<subject>:<window>`. Return 429 with `Retry-After`.
- Don't rely on Netlify's declarative rate-limit rules on the Free plan **[verify]** ([ADR-002](../../../docs/decisions.md)).
- Claude: bounded `max_tokens` per step, Console workspace **spend limit**, Haiku for cheap sub-tasks, prompt caching for system prompts.
- Watch Netlify Free usage (invocations, bandwidth): cache upstream calls, poll with backoff.
- Log usage per job (`usage.input_tokens/output_tokens`) to the audit store.
