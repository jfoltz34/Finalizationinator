---
name: serverless-architecture
description: Design the split between static CDN, Netlify Functions, Netlify Blobs and GitHub with no other servers. Use when deciding where logic or data lives, or reviewing a design for this app.
---
# Static site + serverless architecture

Shape ([04](../../../docs/04-netlify-architecture.md)): static PWA on Netlify CDN → same-origin `/api/*` Netlify Functions → Netlify Blobs (cache, jobs, proposals, audit, ratelimit) and GitHub (source of truth; push to `main` = deploy). **No other servers.**

Rules:
- The browser holds no secrets and calls only `/api/*` (CSP `connect-src 'self'`).
- Functions are stateless; state goes in Blobs (strong consistency for jobs, proposals, counters).
- Every function finishes well within the synchronous limit. Long work uses the step loop ([08](../../../docs/08-long-running-agent-jobs.md), [ADR-002](../../../docs/decisions.md)).
- Content that changes rarely (rule packs, agent list) is built into the deploy; changes go through Approve → commit → redeploy.
- Design for Netlify **Free** usage caps: cache upstream APIs, back off polling, keep steps small.
- Record any architectural change as an ADR.
