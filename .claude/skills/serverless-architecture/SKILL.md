---
name: serverless-architecture
description: Design the split between static CDN, Netlify Functions, Netlify Blobs and GitHub with no other servers. Use when deciding where logic or data lives, or reviewing a design for this app.
---
# Static site + serverless architecture

Shape ([04](../../../docs/04-netlify-architecture.md)): static PWA on Netlify CDN → same-origin `/api/*` Netlify Functions → Netlify Blobs (cache, jobs, proposals, audit, ratelimit) and GitHub (source of truth; push to `main` = deploy). Supabase Auth handles sign-in; its Postgres holds only `auth.*` and `public.profiles` ([ADR-004](../../../docs/decisions.md)). **No servers we run; managed: Netlify, Supabase, GitHub, Anthropic.**

Rules:
- The browser holds no secrets (only the public Supabase URL and publishable key) and calls only `/api/*` and the Supabase Auth origin (CSP `connect-src 'self' <Supabase origin>`). Claude and GitHub are called only from Functions.
- Every function verifies the token and reads the role per request; Functions act as the user toward Supabase (publishable key + user JWT, so RLS applies), never with a secret key ([ADR-005](../../../docs/decisions.md), [ADR-006](../../../docs/decisions.md)).
- Functions are stateless; state goes in Blobs (strong consistency for jobs, proposals, counters).
- Every function finishes well within the synchronous limit. Long work uses the step loop ([08](../../../docs/08-long-running-agent-jobs.md), [ADR-002](../../../docs/decisions.md)).
- Content that changes rarely (rule packs, agent list) is built into the deploy; changes go through Approve → commit → redeploy.
- Design for Netlify **Free** usage caps: cache upstream APIs, back off polling, keep steps small.
- Record any architectural change as an ADR.
