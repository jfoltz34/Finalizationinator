# 12 — Build plan: Supabase Auth + full app build (2026-12-12)

**What this is:** the record of how the expert team builds the Supabase-protected app. It lists the waves, the owner of each task, what each task may write, who reviews it, and the lead's decisions. The machine-readable plan is [12-build-plan.waves.json](12-build-plan.waves.json); the conflict checker runs on that file.

**Goal:** build the Supabase-protected Supplement Export QA PWA with:
- the Agent Console: chat per agent with its own prompt, knowledge and model; proposals shown as a server-side diff; Approve makes one atomic commit to `main`;
- the How it works, Resources and Guide pages;
- `netlify.toml`, with a local run proven;
- real-browser tests, including phone emulation and Approve against mocks;
- the README.

The auth design work (the new `supabase-auth-engineer` agent, ADR-004..006, docs 07, 11 and 13) is part of the same plan. The release pushes to `main`.

**Binding:** [ADR-001..006](decisions.md), the lead decisions D1–D15 ([decisions.md](decisions.md)), the security spec [07](07-agent-console-security.md) and the app contract [13](13-app-contract.md). Planned by `orchestrator` (Rowan); recorded by `software-architect` (Arden, task B6).

## 1. Rules every task followed
- Each task has **one owner** and an explicit **writes** list. Two tasks in the same wave never write the same file, and an expert writes only its own list. Anything else goes to the orchestrator as a `NEEDS` line (skill `handoff-protocol`).
- Experts never commit or push, never touch the live Supabase project (read-only doc search only), never call the real GitHub repo or Anthropic from tests, and never write a secret, key value or real token. They use env var names and the dummy test values in docs/13 §8 only.
- Fixes go back to the original author, who is resumed with its context, not re-dispatched.
- Every artifact has at least one reviewer who isn't its author (§4).

## 2. Waves

### Wave 1: foundations (8 experts in parallel)
| Task | Owner | Writes | Reviewers |
|---|---|---|---|
| A1 | meta-agent (Ada) | `.claude/agents/*.md` (new `supabase-auth-engineer`), skills `supabase-auth-flows`, `supabase-token-verification`, `supabase-rls-roles`, `docs/expert-roster.md`, `docs/agent-brains.md` | security-expert |
| A2 | software-architect (Arden) | `docs/decisions.md` (ADR-004..006, D table), `docs/README.md`, `docs/13-app-contract.md` | security-expert |
| A3 | security-expert (Quinn) | `docs/07-agent-console-security.md`, `knowledge/security-expert/README.md` | software-architect (B6) |
| A4 | netlify-engineer (Nova) | `netlify.toml`, `package.json`, `package-lock.json`, `.gitignore`, `.env.example`, `vite.config.js`, `scripts/write-headers.mjs`, `scripts/dev-local.mjs`, `docs/04-netlify-architecture.md` | security-expert, qa-engineer |
| A5 | pwa-mobile-expert (Kit) | `public/sw.js`, `public/manifest.webmanifest`, `public/icons/**`, `src/pwa/**`, `docs/03-pwa-installability.md` | security-expert, qa-engineer |
| A6 | qa-engineer (Tess) | `tests/mocks/**`, `tests/setup/**`, `playwright.config.mjs`, `vitest.config.mjs`, `docs/10-testing-and-accessibility.md` | security-expert, software-architect (B6) |
| A7 | ui-designer-apple-liquid-glass (Sable) | `src/styles/tokens/ios.css` | frontend-engineer |
| A8 | ui-designer-android-material (Indigo) | `src/styles/tokens/android.css` | frontend-engineer |

`netlify/functions/health.mts` was written in A4 as the public health check (docs/13 §4.1).

### Wave 2: auth lib, chat, front-end shell, resources, plan record, reviews (8 tasks, 7 experts)
| Task | Owner | Writes | Depends on | Reviewers |
|---|---|---|---|---|
| B1 | supabase-auth-engineer (Sloane) | `knowledge/supabase-auth-engineer/**`, `docs/11-supabase-auth.md` | A1, A2, A3 | security-expert, qa-engineer |
| B2 | supabase-auth-engineer (Sloane) | `netlify/functions/_lib/auth.mts`, `netlify/functions/me.mts`, `supabase/migrations/**`, `tests/auth/**` | A1, A2, A3, A4, A6 | security-expert, agent-console-engineer |
| B3 | agent-console-engineer (Ezra) | `scripts/build-agents.mjs`, `_lib/{models,anthropic,http,blobs,ratelimit,audit}.mts`, `agents-list.mts`, `agent-chat.mts`, `tests/chat/**`, `docs/06-agent-console.md` | A2, A3, A4, A6 | security-expert, api-integration-expert |
| B4 | frontend-engineer (Felix) | `index.html`, `auth/**`, `how-it-works/**`, `resources/**`, `src/main.js`, `src/supabase.js`, `src/style.css`, `src/app/**`, `src/pages/{home,auth,how-it-works,resources}/**`, `src/styles/base.css` | A2, A4, A5, A7, A8 | ux-designer-apple-hig, ux-designer-android-material, supabase-auth-engineer |
| B5 | api-integration-expert (Piper) | `src/data/resources.json` | A2 | regulatory-affairs-specialist |
| B6 | software-architect (Arden) | `docs/12-build-plan.md`, `docs/12-build-plan.waves.json`; by the orchestrator's instruction also `docs/decisions.md` and `docs/13-app-contract.md` (contract v2, D8–D15) | A2, A3, A6 | orchestrator |
| R1 | security-expert (Quinn) | none (review of wave 1) | A1, A2, A4, A5, A6 | — |
| R2 | qa-engineer (Tess) | none (review of A4, A5) | A4, A5 | — |

### Wave 3: proposals and Approve, console UI and guide, README, skills sync, E2E specs, reviews of wave 2
| Task | Owner | Writes | Depends on | Reviewers |
|---|---|---|---|---|
| C1 | agent-console-engineer (resumes B3) | `_lib/{allowlist,github,proposals,diff,tools}.mts`, `jobs-create.mts`, `job-step.mts`, `job-get.mts`, `proposal-get.mts`, `proposal-approve.mts`, `proposal-reject.mts`, `audit-list.mts`, `tests/console/**`, `docs/08-long-running-agent-jobs.md` | B2, B3, R1 | security-expert, api-integration-expert, supabase-auth-engineer |
| C2 | frontend-engineer (resumes B4) | `agents/**`, `guide/**`, `src/pages/agents/**`, `src/pages/guide/**` | B3, B4 | ux-designer-apple-hig, ux-designer-android-material, security-expert |
| C3 | netlify-engineer (resumes A4) | `README.md`, `.env.example`, `package.json`, `package-lock.json`, `netlify.toml`, `docs/04-netlify-architecture.md` | B2, B3, R1, R2 | security-expert, qa-engineer |
| C4 | meta-agent (resumes A1) | skills `auth-sessions`, `threat-modeling`, `security-testing`, `netlify-functions`, `secrets-management`, `rate-limiting-cost-control`, `web-security-headers`, `serverless-architecture`, `frontend-engineering`, `release-signoff`, `e2e-device-testing`; `.claude/agents/*.md`; `CLAUDE.md` | A1, A2, A3, B1 | security-expert |
| C5 | qa-engineer | `tests/e2e/**` | A2, A6, B4 | security-expert |
| R3 | security-expert | none (review of B1, B2, B3) | B1, B2, B3 | — |
| R4 | api-integration-expert | none (review of B3) | B3 | — |
| R5 | supabase-auth-engineer | none (review of B4) | B4 | — |

### Wave 4: integration run and peer reviews (8 reviewers in parallel, read-only)
| Task | Owner | Checks |
|---|---|---|
| D1 | qa-engineer | `npm ci`, `npm run build`, `npm test`, mocks + local runner, `tests/e2e` on desktop, iPhone 13 and Pixel 7, axe, the bundle scan, `git grep` for key values and JWTs |
| D2 | security-expert | mandatory full review of every changed file against the docs/07 control IDs; PASS/FAIL |
| D3 | ux-designer-apple-hig | iPhone flows: nav, sign-in, MFA, chat, the Approve dialog, targets, safe areas, zoom |
| D4 | ux-designer-android-material | the same on Pixel 7: back behaviour, reach, small screens, predictive-back-safe dialog |
| D5 | software-architect | code conforms to docs/13 and ADR-001..006; docs, guide and README agree; this file matches what was built |
| D6 | netlify-engineer | deploy readiness: clean build, function sizes, `_headers` in `dist/`, env scopes, Approve refuses outside production, Free-plan limits, rollback steps |
| D7 | supabase-auth-engineer | every function calls `requireUser`/`requireRole` first, the approve-time recheck, `/agents/` gating, migration and README match docs/11 |
| D8 | regulatory-affairs-specialist | the Resources links and regulatory wording |

### Waves 5–7
- **W5 fix:** every finding goes to its author (resumed), in parallel where files don't overlap.
- **W6 re-verify:** qa-engineer re-runs the D1 suite while security-expert re-reviews the fixed findings. **Both must PASS.** W5–W6 repeat at most twice, then the question goes to the lead.
- **W7 release:**
  1. Report to the lead: who did what, what ran in parallel, verdicts, open **[verify]** items and the owner setup still pending (migration, dashboard, env vars, first super_admin).
  2. Commit with the attribution trailers.
  3. `git push origin HEAD:main` (a fast-forward).

  The security PASS plus the QA PASS is the release gate. The lead's original request ("push everything to main") is the approval to push.

## 3. What ran in parallel (dispatch ledger)
| Wave | Ran together | Notes |
|---|---|---|
| W1 | A1, A2, A3, A4, A5, A6, A7, A8 (8 agents in one dispatch) | A8 needed one fix, applied by its author. A2 and A3 finished last; their outputs gate wave 2 |
| W2 | B1, B2, B3, B4, B5, B6, R1 (R2 alongside) | B1 and B2 share an owner but write disjoint files. B6 resumed A2's agent |

Agent IDs for resuming are kept in the orchestrator's dispatch ledger (not in the repo).

## 4. Hand-off map and review pairs
| From | Outputs | Consumed by |
|---|---|---|
| A1 | agent file, 3 skills, roster, brains | B1, B2, R5, D7; C4 (resume) |
| A2 | ADR-004..006, docs/13 contract, README index | B2, B3, B4, B5, B6, C1, C2, C5, D5 |
| A3 | docs/07 controls, ALLOW/DENY, CSP, abuse cases | B1, B2, B3, C1, R1/R3/D2, B6 |
| A4 | package.json, vite config, netlify.toml, headers script, runner, health | B2, B3, B4, R2, C3 (resume), D1, D6 |
| A5 | sw.js, manifest, icons, `registerSW()`, docs/03 | B4, R1, R2, D1 |
| A6 | Supabase/Anthropic/GitHub mocks, token helpers, configs, docs/10 | B2, B3, C1, C5, D1 |
| A7/A8 | token CSS (shared names) | B4, C2, D3, D4 |
| B1 | knowledge folder, docs/11 | C2 (guide), C3 (README), C4 (skills) |
| B2 | `_lib/auth.mts`, `/api/me`, migration, auth tests | B3 (interface), C1, B4/C2, C3, D7 |
| B3 | agents bundle, models, Anthropic client, list, chat | C1 (resume), C2, R3, R4 |
| B4 | shell, home, auth/MFA, How it works, Resources | C2 (resume), C5, R5 |
| B5 | `resources.json` | B4, C2, D8 |
| B6 | this plan; docs/13 v2; D8–D15; review of docs/07 and docs/10 | NEEDS → A3/A6 owners; D5 |
| C1–C5 | full app, README, skills, E2E | D1–D8 |
| D1–D8 | verdicts and findings | W5 → W6 → W7 |

| Artifact | Reviewer(s) (never the author) |
|---|---|
| A1 agent and skills | security-expert (R1, D2) |
| A2 ADRs and contract | security-expert (R1); software-architect self-conformance in D5 |
| A3 docs/07 | software-architect (B6) |
| A4/C3 platform and README | security-expert (R1, D2), qa-engineer (R2, D1), netlify self-check D6 |
| A5 PWA | security-expert (R1), qa-engineer (R2) |
| A6 mocks and docs/10 | security-expert (R1), software-architect (B6) |
| A7/A8 tokens | frontend-engineer (in B4), Wren (D3), Remy (D4) |
| B1 knowledge, docs/11 | security-expert (R3) |
| B2 auth lib, migration | security-expert (R3); agent-console-engineer while integrating in C1; D7 |
| B3 chat back end | security-expert (R3), api-integration-expert (R4) |
| B4 front end | supabase-auth-engineer (R5), Wren (D3), Remy (D4) |
| B5 resources | regulatory-affairs-specialist (D8) |
| C1 Approve path | security-expert (D2), supabase-auth-engineer (D7), qa-engineer (D1) |
| C2 console UI and guide | Wren (D3), Remy (D4), security-expert (D2), architect (D5) |
| C4 skills, CLAUDE.md | security-expert (D2) |
| C5 E2E | security-expert (D2); run by D1 |
| Whole release | security-expert PASS + qa-engineer PASS (W6) |

## 5. Conflict check
Command (repo root):
```bash
node knowledge/orchestrator/examples/01-wave-plan-agent-console-mvp/check-wave-conflicts.mjs docs/12-build-plan.waves.json
```
Result on 2026-12-12: `FAIL: 4 waves, 32 tasks, 2 errors, 1 warnings, owners checked against 16 agents`, plus `NOTE` lines for the tasks that write off-allow-list paths (`.claude/**`, `netlify/**`, `scripts/**`, `package.json`, `public/sw.js`). Those paths are built in this reviewed session, never through Console Approve, so the notes are expected.

Both errors and the warning are known and accepted:
- **`ERROR A4/C3: never write secret files (.env.example)`: false positive.** The checker treats every `.env*` file as a secret file. `.env.example` holds only variable **names**, placeholders and the dummy test values from docs/13 §8 (`sb_publishable_TEST_ONLY`, `test-anthropic-key`, …), never a real value. It is committed on purpose so the owner knows which variables to set. A4 writes it in wave 1 and C3 in wave 3, so there's no overlap. Netlify secret scanning and the D1 `git grep` for key values cover the real risk. (When the orchestrator first ran the checker, it removed `.env.example` from the writes lists to get a clean `OK`; this file records the real lists.)
- **`WARN wave 2: supabase-auth-engineer owns B1 and B2`: intentional.** B1 (knowledge folder and docs/11) and B2 (auth library, `/api/me`, migration, auth tests) write disjoint files. They are two dispatches of the same new agent, because docs/11 and the code must say the same thing and that agent owns both. B2 codes against docs/13 §5, not against B1's output, so they can run at the same time.

No write overlaps inside any wave and no bad dependencies.

## 6. Lead decisions
The full table is in [decisions.md](decisions.md) ("Lead decisions"). Summary:

| # | Topic | Status |
|---|---|---|
| D1 | JWT verification `auto`; Approve also calls getUser | Decided |
| D2 | Supabase Free plan; custom SMTP before real users | Default |
| D3 / D10 | Open sign-up with email confirmation | **Decided: on** |
| D4 | MFA (aal2) enforced from day one; `REQUIRE_AAL2` break-glass never unlocks Approve | Decided |
| D5 | CAPTCHA off at launch | Default |
| D6 | Deploy Previews can't sign in; Approve refuses outside production | Default |
| D7 | First super_admin = the lead, promoted by the owner after TOTP enrolment | Default |
| D8 | Step-up TOTP (≤ 10 min) on every Approve | **Decided: adopted** |
| D9 | Content-only Approve | **Decided: no**; keep the baseline ALLOW list with the docs/07 DENY list, executable badge, red flags and step-up |
| D11 | Leaked-password protection | **Decided: off** (Pro only); documented; password length ≥ 12; MFA for console users |
| D12 | Root page HTML stays off the allow-list | Default |
| D13 | `GITHUB_REPO=jfoltz34/Finalizationinator`; tests use mocks only | Default |
| D14 | The owner applies the migration and dashboard setup | Default |
| D15 | Claude Console spend limit before adding the key | Default |
| D16–D23 | Wave-2 decisions: HS256 refused and asymmetric keys required for go-live; global sign-out with local fallback; TOTP before promotion; exact redirect URLs; `FUNCTION_TIME_LIMIT_MS` default 26000; `SITE_URL` as the production origin; no model fallbacks; `anthropic-version` 2026-10-21 (full text in [decisions](decisions.md)) | Decided |

**Numbering map:** the orchestrator's plan §5 used D8–D11 for page HTML, `GITHUB_REPO`, setup and spend. docs/07 §11 used D8–D11 for step-up, content-only Approve, sign-up and leaked-password protection, and the lead answered with those numbers. To keep the lead's numbers, the plan's four are now **D12–D15**.

## 7. Open items carried into later waves
- **[verify] amr refresh:** does a TOTP verify inside an existing `aal2` session refresh the `amr` timestamp that step-up needs? (B1)
- **[verify] Netlify limits:** the sync limit and background functions on Free. Keep steps well under 10 s.
- **[verify] Netlify env semantics:** `URL` and `DEPLOY_PRIME_URL` per context; `context.ip`; how secret scanning treats the inlined publishable key.
- **[verify] Supabase Free plan:** project pausing and the email rate limit.
- **Residual risk the lead must accept (docs/07 §11):** one human approves an agent's change straight to production (ADR-001).
