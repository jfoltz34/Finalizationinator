# Expert roster: agents to design, build, test, deploy and run the app

**The app:** an installable PWA on Netlify for the QA department of a dietary-supplement manufacturer in Tampa, FL. It compiles export documentation and Ministry of Health requirements for Europe and Asia. It is a static front end plus Netlify Functions, which make the Claude and GitHub calls, with Supabase Auth for sign-in and roles. There are no servers we run; the managed services are Netlify, Supabase, GitHub and Anthropic. It also includes an **Agent Console** where these agents can be chatted with and can propose changes that are committed only after a signed-in `super_admin` approves them (see [06](06-agent-console.md), [07](07-agent-console-security.md)).

Each agent below is one file, `.claude/agents/<name>.md` (built), and each skill is `.claude/skills/<skill-id>/SKILL.md` (§4), with `name`, `description`, `model`, `personality` and a system prompt (format in [06 §1](06-agent-console.md)). Models, first names and personalities: see [agent-brains.md](agent-brains.md).

## 1. The team (16 agents)

### Required roles
| # | Agent (`name`) | Persona | Model | One-line job |
|---|----------------|---------|-------|--------------|
| 1 | `orchestrator` | **Rowan** | opus | Runs the team: breaks the lead's goals into tasks, assigns them to the right agent, tracks progress, settles conflicts between agents and brings every proposed change to the lead for approval. |
| 2 | `meta-agent` | **Ada** | opus | Builds and improves the agents themselves: writes and revises `.claude/agents/*.md`, tunes prompts, models and tool access, and runs evals to show that a change made an agent better. |
| 3 | `software-architect` | **Arden** | opus | Owns the overall design: static site + Functions + Blobs + GitHub, repo layout, data model (rule packs, proposals, jobs), and the decision records every other agent builds against. |
| 4 | `api-integration-expert` | **Piper** | sonnet | Builds and maintains the Function proxies for eCFR, openFDA, USITC DataWeb and HTS: requests, caching, retries, key handling, and normalizing responses into the app's data model. |
| 5 | `pwa-mobile-expert` | **Kit** | sonnet | Makes the app installable and dependable on iPhone and Android: manifest, service worker, offline caching, update flow, iOS install guidance, and the call on whether a native wrapper is ever needed. |
| 6 | `security-expert` | **Quinn** | opus | Owns the threat model and reviews every change touching auth, secrets, the GitHub token, the path allow-list, CSP, rate limits or prompt-injection defences; can block a release. |
| 7 | `agent-console-engineer` | **Ezra** | opus | Builds the Agent Console back end and its wiring: agent list, streamed chat, step-loop agent jobs, tool loop, proposals, and the Approve → GitHub commit → redeploy path. |
| 8 | `ui-designer-apple-liquid-glass` | **Sable** | sonnet | Designs the iOS-feel visual layer in Apple's Liquid Glass style (translucent materials, depth, typography, iconography), made to work on the web with accessible fallbacks. |
| 9 | `ux-designer-apple-hig` | **Wren** | sonnet | Designs flows, navigation and interaction on iPhone/iPad by Apple's Human Interface Guidelines, including the iOS Add-to-Home-Screen experience. |
| 10 | `ui-designer-android-material` | **Indigo** | sonnet | Designs the Android-feel visual layer in Material 3 / Material You (dynamic colour, shape, elevation, motion) within the same web codebase. |
| 11 | `ux-designer-android-material` | **Remy** | sonnet | Designs flows, navigation and interaction on Android by Material and Android guidance (back gesture, install prompt, adaptive layouts for foldables/tablets). |
| 12 | `qa-engineer` | **Tess** | sonnet | Owns the test strategy and suites (unit, function, contract, Playwright E2E, device and accessibility tests) and signs off that each release works. |
| 13 | `netlify-engineer` | **Nova** | sonnet | Owns the Netlify side: `netlify.toml`, Functions config and limits, environment variables and scopes, Blobs stores, deploy previews, rollbacks, and the GitHub → Netlify deploy pipeline. |

### Added roles (needed for this app specifically)
| # | Agent (`name`) | Model | One-line job | Why it is needed |
|---|----------------|-------|--------------|------------------|
| 14 | `regulatory-affairs-specialist` (**Margot**) | opus | Curates and keeps current the per-country rule packs and the export document-pack templates (EU, UK, China, Japan, Korea, ASEAN, India…), with a source and a verification date for every requirement. | The app's main value is correct regulatory content. None of the APIs cover foreign Ministry of Health rules ([02](02-data-apis.md)), and no engineering role can judge it. It *proposes*; the human QA lead signs off. |
| 15 | `frontend-engineer` (**Felix**) | sonnet | Turns the four designers' work into one platform-adaptive web front end (components, routing, state, document-pack screens and PDF/DOCX output). | The designers specify and the PWA expert covers install/offline, but someone has to build the screens. Without this role, four design specs have no single owner in code. |
| 16 | `supabase-auth-engineer` (**Sloane**) | opus | Owns sign-in and authorization with Supabase Auth: browser flows (PKCE, Google, reset, MFA), token and role checks in every Function, the approve-time recheck, and the `profiles` table with RLS and the super_admin runbook. | Supabase Auth replaced the shared password gate. Who may reach the console, and so who can Approve a commit to production, now depends on token verification, a live role read and MFA. That needs one owner with deep, specific knowledge; `security-expert` reviews it rather than building it. |

**Considered but not added:** a separate accessibility specialist (shared by both UX designers and QA, below), a DevOps/CI engineer (covered by `netlify-engineer` + `qa-engineer`; there are no servers), a technical writer (each agent documents its own area; `orchestrator` keeps the index), a data engineer (the data is small JSON rule packs and cached API responses).

**Design note for 8–11:** there is **one web codebase**. The Apple and Android designers do not make two apps. They define one design system with platform-adaptive tokens and behaviours (detected at runtime), and `frontend-engineer` builds it. Sable's Liquid Glass must degrade under `prefers-reduced-transparency`, `prefers-contrast` and forced-colours, and keep text contrast at least 4.5:1 over translucent surfaces.

## 2. Skills and who shares them

Agent short codes: **ORC** orchestrator · **META** meta-agent · **ARC** software-architect · **API** api-integration-expert · **PWA** pwa-mobile-expert · **SEC** security-expert · **ACE** agent-console-engineer · **SABLE** ui-designer-apple-liquid-glass · **WREN** ux-designer-apple-hig · **AUI** ui-designer-android-material · **AUX** ux-designer-android-material · **QA** qa-engineer · **NET** netlify-engineer · **REG** regulatory-affairs-specialist · **FE** frontend-engineer · **SUP** supabase-auth-engineer

### 2.1 Leadership and agent operations
| Skill | What it covers | Agents |
|-------|----------------|--------|
| Hand-off protocol | Standard brief and hand-off block; all hand-offs go through the orchestrator | all agents |
| Task decomposition & delegation | Turning goals into tasks with owners, inputs, done-criteria; sequencing dependencies | ORC, ARC |
| Agent definition authoring | `.claude/agents/*.md` front matter, system prompts, personas, tool lists, model choice | META, ORC |
| Agent evaluation | Eval sets, before/after comparison, catching regressions in agent behaviour | META, QA |
| Prompt engineering & prompt-injection awareness | Clear instructions, delimiting untrusted data, refusal of injected instructions | META, ACE, SEC, REG |
| Change review & approval workflow | Reading diffs, writing rationale, presenting a change for human Approve | ORC, ACE, SEC, ARC |
| Decision records & technical writing | ADRs, docs in `docs/`, clear hand-offs between agents | ARC, ORC, all others (for their own area) |

### 2.2 Architecture and back end (Netlify Functions)
| Skill | What it covers | Agents |
|-------|----------------|--------|
| Static-site + serverless architecture | Splitting work between CDN, Functions, Blobs, GitHub; no extra servers | ARC, NET, ACE |
| Netlify Functions (TypeScript, Web `Request`/`Response`) | Handlers, `config.path`, streaming responses, background (`-background`) functions, limits | NET, ACE, API, ARC, SUP |
| Netlify Blobs | Stores, strong vs eventual consistency, keys, job/proposal/audit/cache data | NET, ACE, API |
| Netlify configuration & deploys | `netlify.toml`, redirects, headers, env-var scopes, deploy previews, rollback, `netlify dev` | NET, PWA (headers, SW caching), SEC (headers/CSP) |
| Data modelling & JSON Schema | Rule packs, product data, proposals, jobs; schema validation | ARC, REG, API, ACE |
| Long-running job design | Start → background → poll, checkpoints, idempotency, cancellation | ACE, ARC, NET |

### 2.3 External APIs
| Skill | What it covers | Agents |
|-------|----------------|--------|
| eCFR, openFDA, USITC DataWeb, HTS APIs | Endpoints, query syntax, keys (DataWeb token, openFDA key), limits, quirks | API, REG (what to ask for and how to read results) |
| HTTP integration patterns | Timeouts, retries/backoff, caching, error mapping, fixtures | API, ACE, NET |
| Claude API | Messages API, model IDs, tool-use loop, streaming SSE, errors/429/529, prompt caching, spend limits | ACE, META, ARC |
| GitHub REST API | Contents API, Git Database API atomic commits, fast-forward refs, PR flow, rate limits | ACE, SEC, NET |

### 2.4 Security
| Skill | What it covers | Agents |
|-------|----------------|--------|
| Threat modelling | Assets, attackers, abuse cases for a public site that can spend money and change itself | SEC, ARC, SUP |
| Authentication & sessions | Supabase session model: Bearer tokens (no cookies), per-request check order, Origin/JSON checks, auth-failure limit, sign-out; the password gate is superseded | SEC, ACE |
| Supabase auth flows | supabase-js with PKCE: sign up, sign in, reset, Google, MFA TOTP enrol/verify; generic errors; accessible forms | SUP, SEC, FE |
| Supabase token verification | `requireUser`/`requireRole`, JWKS with getUser fallback, live role read, aal2, 401 vs 403, approve recheck | SUP, SEC, ACE |
| Supabase roles & RLS | `profiles` table, RLS policy, revokes, signup trigger, super_admin runbook, PGlite tests | SUP, SEC, QA, ARC |
| Secrets management | Env vars with Functions scope, secret scanning, no secrets in browser bundles, rotation | SEC, NET, ACE, SUP |
| Least-privilege tokens | Fine-grained PAT (one repo, Contents R/W), GitHub App option, expiry | SEC, ACE, NET, SUP |
| Path allow-list & input validation | Path normalization, deny-lists, size limits, re-validation at approve time | SEC, ACE, QA |
| Rate limiting & cost control | Per-session/IP counters, Netlify rate-limit config, Claude spend limits | SEC, ACE, NET, SUP |
| Web security headers | CSP, `frame-ancestors`, `nosniff`, Permissions-Policy | SEC, NET, PWA, FE, SUP |

### 2.5 PWA, mobile and front end
| Skill | What it covers | Agents |
|-------|----------------|--------|
| Web app manifest & installability | Chromium criteria, `beforeinstallprompt`, iOS Add to Home Screen, icons/maskable icons | PWA, WREN, AUX |
| Service workers & offline | Precache, network-first, no caching of auth/agent routes, update flow | PWA, FE, SEC (cache rules) |
| iOS/Safari & Android/Chrome platform quirks | Storage eviction, push limits, safe areas, back gesture, viewport units | PWA, WREN, AUX, FE |
| Native wrapper judgment (Capacitor) | When a PWA isn't enough; keeping code wrapper-ready | PWA, ARC |
| Front-end engineering | HTML/CSS/TypeScript, components, state, streaming chat UI, diff viewer | FE, ACE (console screens), PWA |
| Document generation | Accessible PDF/DOCX export packs, multilingual labels | FE, REG, API |
| Performance | Bundle size, Core Web Vitals on mid-range phones | FE, PWA, QA |

### 2.6 Design
| Skill | What it covers | Agents |
|-------|----------------|--------|
| Apple Human Interface Guidelines | iOS navigation, controls, gestures, typography (SF-like system font stack) | WREN, SABLE |
| Liquid Glass visual language on the web | Translucent materials via `backdrop-filter`, depth, highlights, and fallbacks | SABLE, FE |
| Material Design 3 / Android guidance | Navigation bar/rail, FABs, dynamic colour, shape, motion, predictive back | AUX, AUI |
| Interaction & information design | Flows for product → country → document pack; Agent Console chat, job and approval flows | WREN, AUX, ACE |
| Visual design & design tokens | Colour, type scale, spacing, elevation, light/dark; one token set with platform variants | SABLE, AUI, FE |
| Cross-platform design reconciliation | One codebase with platform-adaptive behaviour instead of two apps | SABLE, WREN, AUI, AUX, FE, ARC |
| Accessibility (WCAG 2.2 AA) | Contrast over glass, reduced motion/transparency, focus order, live regions, target size, screen readers | WREN, AUX, SABLE, AUI, FE, QA |
| Content & microcopy | Plain-language labels, regulatory warnings, approval-dialog wording | WREN, AUX, REG |

### 2.7 Quality and testing
| Skill | What it covers | Agents |
|-------|----------------|--------|
| Test strategy & automation | Vitest unit/function tests, mocks (msw), contract fixtures, CI | QA, API, ACE, FE, SUP |
| End-to-end & device testing | Playwright with iPhone/Pixel emulation, real-device install checks, offline tests | QA, PWA |
| Accessibility testing | axe-core in E2E, VoiceOver/TalkBack, keyboard, zoom/reflow | QA, WREN, AUX |
| Security testing | Path-traversal cases, auth bypass, CSRF, secret-in-bundle checks | QA, SEC, SUP |
| Release sign-off | Deploy-preview checks, regression checks, rollback rehearsal | QA, NET, ORC |

### 2.8 Domain
| Skill | What it covers | Agents |
|-------|----------------|--------|
| US supplement regulation (21 CFR 101, 111, 117, 190; FD&C Act §801(e)) | Export eligibility, GMP evidence, certificates of free sale | REG, API |
| EU / UK / EEA food-supplement law | Dir. 2002/46/EC, Regs. 1169/2011, 1924/2006, 1925/2006, 1333/2008, 2015/2283, 2023/915; member-state notifications | REG |
| Asian regulators | China SAMR/GACC, Japan MHLW/CAA, Korea MFDS, Taiwan TFDA, Singapore HSA, Malaysia NPRA, Thai FDA, Vietnam MoH, Philippines FDA, Indonesia BPOM, India FSSAI, Hong Kong CFS | REG |
| Dosage-form knowledge (gummies, capsules, softgels) | Gelatin/halal/BSE, E171, colours, sweeteners, stability | REG, QA (for test data), WREN/AUX (warning UI) |
| Tariff classification & export documents | HS-6 / HTS / Schedule B, certificates of origin, apostille/legalization, EEI | REG, API |

## 3. Who owns what (quick map)
| Area of the app | Lead | Reviewers |
|-----------------|------|-----------|
| Architecture & ADRs | ARC | ORC, SEC, NET |
| Data API proxies | API | ARC, SEC, QA |
| Rule packs & document templates | REG | QA lead (human sign-off), ARC (schema) |
| Front end & design system | FE | SABLE, WREN, AUI, AUX, PWA |
| Install/offline | PWA | WREN, AUX, QA |
| Agent Console | ACE | SEC (mandatory), ARC, QA |
| Authentication & roles | SUP | SEC (mandatory), ACE, QA |
| Netlify config & deploys | NET | SEC, QA |
| Agent definitions | META | ORC, SEC (tool access) |
| Tests & release | QA | ORC, NET |
| Team coordination | ORC | the human project lead |

## 4. Skill IDs (as built in `.claude/skills/`)
Each skill in §2 is a project skill with this ID. Agents preload theirs through the `skills:` field. This table is the source of truth; `meta-agent` keeps it, the agent files and the skill folders in sync.

| Skill ID | Agents |
|----------|--------|
| `handoff-protocol` | all agents |
| `technical-writing-adr` | all agents |
| `task-decomposition` | ORC, ARC |
| `agent-authoring` | META, ORC |
| `agent-evaluation` | META, QA |
| `prompt-engineering` | META, ACE, SEC, REG |
| `change-review-approval` | ORC, ACE, SEC, ARC |
| `serverless-architecture` | ARC, NET, ACE |
| `netlify-functions` | NET, ACE, API, ARC, SUP |
| `netlify-blobs` | NET, ACE, API |
| `netlify-config-deploys` | NET, PWA, SEC |
| `data-modeling-json-schema` | ARC, REG, API, ACE |
| `long-running-jobs` | ACE, ARC, NET |
| `regulatory-data-apis` | API, REG |
| `http-integration-patterns` | API, ACE, NET |
| `claude-api` | ACE, META, ARC |
| `github-rest-commits` | ACE, SEC, NET |
| `threat-modeling` | SEC, ARC, SUP |
| `auth-sessions` | SEC, ACE |
| `supabase-auth-flows` | SUP, SEC, FE |
| `supabase-token-verification` | SUP, SEC, ACE |
| `supabase-rls-roles` | SUP, SEC, QA, ARC |
| `secrets-management` | SEC, NET, ACE, SUP |
| `least-privilege-tokens` | SEC, ACE, NET, SUP |
| `path-allowlist-validation` | SEC, ACE, QA |
| `rate-limiting-cost-control` | SEC, ACE, NET, SUP |
| `web-security-headers` | SEC, NET, PWA, FE, SUP |
| `pwa-manifest-install` | PWA, WREN, AUX |
| `service-worker-offline` | PWA, FE, SEC |
| `mobile-platform-quirks` | PWA, WREN, AUX, FE |
| `native-wrapper-judgment` | PWA, ARC |
| `frontend-engineering` | FE, ACE, PWA |
| `document-generation` | FE, REG, API |
| `web-performance` | FE, PWA, QA |
| `apple-hig` | WREN, SABLE |
| `liquid-glass-web` | SABLE, FE |
| `material-design-3` | AUX, AUI |
| `interaction-design` | WREN, AUX, ACE |
| `design-tokens-visual` | SABLE, AUI, FE |
| `cross-platform-design` | SABLE, WREN, AUI, AUX, FE, ARC |
| `accessibility-wcag` | WREN, AUX, SABLE, AUI, FE, QA |
| `ux-microcopy` | WREN, AUX, REG |
| `test-automation` | QA, API, ACE, FE, SUP |
| `e2e-device-testing` | QA, PWA |
| `accessibility-testing` | QA, WREN, AUX |
| `security-testing` | QA, SEC, SUP |
| `release-signoff` | QA, NET, ORC |
| `us-supplement-regulation` | REG, API |
| `eu-supplement-law` | REG |
| `asia-supplement-regulators` | REG |
| `dosage-form-compliance` | REG, QA, WREN, AUX |
| `tariff-export-documents` | REG, API |
