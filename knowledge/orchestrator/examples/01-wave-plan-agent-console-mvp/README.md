# Example 01: wave plan for the Agent Console MVP

**Goal:** plan the Agent Console MVP (list agents, streamed chat, step-loop job, proposal, Approve → commit to `main`) as parallel waves with one owner per task, honouring ADR-001..003, and check the plan for file conflicts before dispatch.

## Files
| File | What it is |
|--|--|
| `wave-plan.json` | The final plan: 6 waves, 21 tasks, owners, files each task writes, dependencies, reviewers, done-criteria for the goal |
| `briefs.md` | The brief for every wave-1 task in full, and condensed briefs for waves 2-6 |
| `wave-plan.draft-with-conflicts.json` | A realistic first draft with the mistakes the checker catches |
| `check-wave-conflicts.mjs` | Node 22 script, no dependencies: checks a plan |
| `check-wave-conflicts.test.mjs` | `node:test` tests for the checker and both plans |

## The waves at a glance
| Wave | Parallel tasks (owner) | Waits for |
|--|--|--|
| 1 | T1 architect (contract, schemas) · T2 security (control checklist) · T3 Wren · T4 Android UX · T5 Sable · T6 Android UI · T7 netlify (netlify.toml, package.json) · T8 QA (harness, fixtures) | none |
| 2 | T9 console engineer (gate, list, chat) · T10 front end (screens) · T11 PWA (sw.js) · T12 QA (contract + allow-list tests) | wave 1 |
| 3 | T13 console engineer (step loop, proposals, Approve) · T14 front end (step driver, review UI) · T15 QA (function + E2E tests) | T9, T10, T12 |
| 4 | T16 security review · T17 QA sign-off · T18 architect conformance · T19 netlify env-var check | wave 3 |
| 5 | T20 orchestrator → lead approval → commit to `main` | wave 4 |
| 6 | T21 QA smoke test, first Console Approve on a `docs/` file, rollback rehearsal | T20 |

In each wave the orchestrator sends **all** Agent calls in one message (knowledge/orchestrator/docs/01, "Running subagents in parallel"; max wave size 8, under the ≥ 20 concurrency cap).

## What the checker verifies
1. No two tasks in the same wave write overlapping paths (globs with `*`, `**`; overlap is judged conservatively).
2. Every `depends_on` points to a task in an **earlier** wave.
3. Each task has exactly one owner, and owners/reviewers exist in `.claude/agents/`.
4. A task writing a security-sensitive path (`.claude/**`, `netlify/**`, `netlify.toml`, `.github/**`, `scripts/**`, `package.json`, `package-lock.json`, `public/sw.js`) must have `security-expert` as reviewer, and gets a NOTE that it ships only through a reviewed session, never Console Approve (CLAUDE.md, docs/07 §4).
5. No task may write secret files (`.env*`, `*.pem`, `*.key`).
6. Warns when one owner has two tasks in a wave, or reviews its own work.

What the draft got wrong and how the final plan fixes it:
- `docs/README.md` written by T1 and T2 → only T1 updates the index.
- `package.json` written by T7 and T8 → T7 is sole owner; T8 sends its devDependencies as a NEEDS line.
- T12 in wave 1 depends on T1 → moved to wave 2.
- `tests/**` (T8) overlaps `tests/contract/**` (T12) → T8 narrowed to `tests/setup/**`, `tests/fixtures/**`.
- `public/**` (T11) overlaps `public/console/index.html` (T10) → T11 writes only `public/sw.js`; console HTML lives in `src/console/**`.
- `netlify/functions/**` and `public/sw.js` without security-expert → added as reviewer.

## Why it is good
- One owner per task, verifiable done-criteria, reviewers named up front (task-decomposition skill; knowledge docs/06).
- Same-file edits are serialized or split (agent-teams best practice "Avoid file conflicts", docs/03).
- Briefs restate ADRs and the WRITES list because subagents do not see the orchestrator's conversation (docs/01, docs/04).
- T13 **resumes** the T9 agent with SendMessage instead of re-briefing a fresh one (docs/02).
- ADR-002: no background functions anywhere; the job runner is the browser step loop. ADR-001: one fast-forward commit, no PR step. ADR-003: Contents R/W only, token production-only (T19).
- Paths on the Console deny-list are built in this reviewed session and committed by the lead; the first Console Approve is a `docs/` file.

## Verified
`node --test knowledge/orchestrator/examples/01-wave-plan-agent-console-mvp/check-wave-conflicts.test.mjs` → `# pass 6`, `# fail 0` (Node v22.23.5, 2026-12-12).

`node knowledge/orchestrator/examples/01-wave-plan-agent-console-mvp/check-wave-conflicts.mjs knowledge/orchestrator/examples/01-wave-plan-agent-console-mvp/wave-plan.json` (from repo root) → `OK: 6 waves, 21 tasks, 0 errors, 0 warnings, owners checked against 15 agents`, exit 0.

Same command on `wave-plan.draft-with-conflicts.json` → `FAIL: 2 waves, 8 tasks, 8 errors, 1 warnings`, exit 1, with these lines:
```
WARN  wave 1: qa-engineer owns T8 and T12; merge into one brief or check they share no context
ERROR T8: writes security-sensitive package.json but security-expert is not a reviewer
ERROR T12: depends on T1, which is not in an earlier wave
ERROR wave 1: T1 (software-architect) and T2 (security-expert) both write docs/README.md
ERROR wave 1: T7 (netlify-engineer) and T8 (qa-engineer) both write package.json
ERROR wave 1: T8 (qa-engineer) and T12 (qa-engineer) both write tests/** ~ tests/contract/**
ERROR T9: writes security-sensitive netlify/functions/** but security-expert is not a reviewer
ERROR T11: writes security-sensitive public/** but security-expert is not a reviewer
ERROR wave 2: T11 (pwa-mobile-expert) and T10 (frontend-engineer) both write public/** ~ public/console/index.html
```
