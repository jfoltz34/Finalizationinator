# Briefs for the Agent Console MVP waves

Every brief is self-contained: the expert sees only its system prompt, CLAUDE.md, its skills and this text (knowledge/orchestrator/docs/01). Common block appended to every brief:

```
BINDING: ADR-001 Approve makes one fast-forward commit straight to main (no branch, no PR, no Pull requests permission).
         ADR-002 Netlify Free: jobs use the browser-driven step loop (POST /api/jobs/:id/step); no background functions.
         ADR-003 GitHub via fine-grained PAT, Contents R/W on Finalizationinator only, <= 90 days, env var GITHUB_TOKEN (Functions scope, production only).
         Secrets only in Netlify env vars. Claude and GitHub are called only from Netlify Functions.
YOU WRITE ONLY the files listed under WRITES. Anything else -> NEEDS line.
RETURN exactly: STATUS / SUMMARY / CHANGED / DECISIONS / NEEDS / RISKS (skill handoff-protocol).
```

## Wave 1 (dispatched in one message, 8 Agent calls)

**T1 software-architect**
- GOAL: Write the Console API contract and JSON Schemas for job, proposal and audit event.
- CONTEXT: docs/06-agent-console.md §2 and §4, docs/08-long-running-agent-jobs.md (step loop), docs/07-agent-console-security.md §4 and §8.
- WRITES: docs/11-console-api-contract.md, schemas/job.schema.json, schemas/proposal.schema.json, schemas/audit-event.schema.json, docs/README.md (index line; you are the only writer of it this wave).
- DONE WHEN: every endpoint in 06 §2 has method, path, request/response shape, error codes (401, 403 Origin, 409 stale, 422, 429); proposal schema includes `baseCommit`, `contentHash`, `changes[].path/action/content/beforeSha`, `status` enum; job schema has `step`, `status`, `usage`, `proposalId`; schemas are draft 2020-12 and validate the 06 §4 example.
- REVIEWERS: security-expert, netlify-engineer.

**T2 security-expert**
- GOAL: Add an "MVP control checklist" section to docs/07 that later reviews will check against: gate, CSRF/Origin, step-loop limits (steps, tokens, per-job lock), Approve re-checks, red-flag scan, audit trailers.
- CONTEXT: docs/07-agent-console-security.md, docs/decisions.md, docs/09-github-commits.md.
- WRITES: docs/07-agent-console-security.md.
- DONE WHEN: each control has an id (e.g. SEC-APPROVE-03), a testable statement and the endpoint it applies to; abuse cases include path traversal, deny-listed path, replayed approve with old contentHash, stale base commit, injected instructions in tool results.
- REVIEWERS: software-architect.

**T3 ux-designer-apple-hig (Wren)** and **T4 ux-designer-android-material**
- GOAL: Flows for agent list → chat → "Run as task" → job progress → proposal review → Approve confirm, on iPhone (T3) and Android (T4).
- CONTEXT: docs/06-agent-console.md §3, docs/07 §7 (warning badge for src/public changes).
- WRITES: T3 docs/design/console-flows-ios.md; T4 docs/design/console-flows-android.md.
- DONE WHEN: the Approve dialog wording states what happens ("Commit 3 files to main and redeploy the live site"), shows executable-vs-content risk, and needs a second confirmation on red flags; job progress has a live region; Stop and Reject are reachable with one hand.
- REVIEWERS: frontend-engineer, qa-engineer.

**T5 ui-designer-apple-liquid-glass (Sable)** and **T6 ui-designer-android-material**
- GOAL: Console tokens (surfaces, diff colours for added/removed lines, badge colours) for each platform.
- WRITES: T5 src/styles/tokens/ios.css; T6 src/styles/tokens/android.css. Shared token names go in your DECISIONS so frontend-engineer can map them.
- DONE WHEN: text over glass/surfaces ≥ 4.5:1; diff colours are not the only signal (+/− markers); reduced-transparency and forced-colours fallbacks (T5).
- REVIEWERS: frontend-engineer.

**T7 netlify-engineer**
- GOAL: `/api/*` → functions redirects, security headers stub, build command running scripts/build-agents.mjs then Vite; add devDependencies requested by qa-engineer (vitest, msw, @playwright/test) and agent-console-engineer (@anthropic-ai/sdk, @netlify/blobs, @netlify/functions, gray-matter). You are the **only** writer of package.json this wave.
- CONTEXT: docs/04-netlify-architecture.md, docs/decisions.md ADR-002 [verify] list.
- WRITES: netlify.toml, package.json, docs/04-netlify-architecture.md.
- DONE WHEN: each ADR-002 [verify] item is confirmed with a source or still marked [verify] with the reason; no secret in netlify.toml; CSP `connect-src 'self'`.
- REVIEWERS: security-expert (mandatory: headers, build), qa-engineer.

**T8 qa-engineer**
- GOAL: Test harness: Vitest config, msw handlers, Playwright config with iPhone and Pixel projects, recorded fixtures for GitHub Git Database API (ref, commit, tree, 422 on non-fast-forward, 401) and Anthropic Messages (tool_use, end_turn, 429).
- WRITES: vitest.config.ts, playwright.config.ts, tests/setup/**, tests/fixtures/**. Do **not** edit package.json: list your devDependencies under NEEDS for netlify-engineer (already passed to T7).
- DONE WHEN: `npx vitest run` passes with a placeholder test; fixtures contain no real tokens.
- REVIEWERS: netlify-engineer.

## Wave 2 (after T1, T2, T7, T8 report done)
- **T9 agent-console-engineer**: session gate (`requireSession`), login lockout (Blobs counter, strong consistency), `GET /api/agents` (no system prompts), streamed `POST /api/agents/:name/chat`, scripts/build-agents.mjs (also preloads each agent's `skills:` bodies server-side). Reviewers: security-expert, software-architect, qa-engineer.
- **T10 frontend-engineer**: console screens in src/console/** against docs/11 with msw mocks; uses both token files; chat log `role="log"`, Stop aborts fetch. Reviewers: Wren, Android UX, pwa-mobile-expert.
- **T11 pwa-mobile-expert**: public/sw.js network-only for `/api/**`, never caches console responses or cookies. Reviewers: security-expert (mandatory: service worker), qa-engineer.
- **T12 qa-engineer**: contract tests from schemas; allow-list cases from docs/07 §4 written test-first (traversal, backslash, `//`, encoded separators, deny-wins, size and count limits). Reviewer: security-expert.

## Wave 3
- **T13 agent-console-engineer** (resume the T9 agent with SendMessage: it already holds the gate code): jobs + step loop (one Claude call per step, max 20 steps, per-job lock 60 s), proposals, allow-list re-check at approve, Git Database API commit with `force: false`, stale handling on 422, reject, audit with `Agent:` / `Proposal:` trailers; refuse to run unless `CONTEXT === "production"`.
- **T14 frontend-engineer**: browser step-loop driver with backoff, resume on `visibilitychange`; proposal review with server-generated diff and the T3/T4 Approve dialog.
- **T15 qa-engineer**: function tests for approve (stale 422, expired token 401, deny-listed path rejected, contentHash mismatch) and Playwright console E2E.

## Wave 4 (read-only reviews, in parallel)
T16 security-expert (controls from T2 checklist), T17 qa-engineer (CI, axe, E2E, sign-off draft), T18 software-architect (schemas, ADRs), T19 netlify-engineer (env-var checklist in Netlify UI; no GitHub token in Deploy Previews).

## Waves 5-6
T20 orchestrator presents to the lead and, on approval, commits to `main` in this reviewed session (these paths are off the Console allow-list). T21 qa-engineer smoke-tests production and runs the first Console Approve on a `docs/` file, then rehearses rollback.
