# CLAUDE.md: Supplement Export QA PWA

An installable PWA on **Netlify** for the QA department of a dietary-supplement manufacturer in Tampa, FL. It compiles export documentation and Ministry of Health / regulator requirements for gummies, capsules and softgels going to Europe and Asia. Architecture: **static front end + Netlify Functions** (which make the Claude and GitHub calls) + Netlify Blobs, with **Supabase Auth** for sign-in and roles. **No servers we run; managed: Netlify, Supabase, GitHub, Anthropic.** It also hosts an **Agent Console** where the agents below can be chatted with and can propose changes that are committed only after a signed-in `super_admin` clicks Approve.

Start with `docs/README.md` (research index) and `docs/decisions.md` (binding decisions).

## Binding decisions (docs/decisions.md)
- **ADR-001:** Console Approve commits **straight to `main`**, which deploys production. No PR stage.
- **ADR-002:** **Netlify Free plan**. Long agent jobs use the browser-driven step loop; no reliance on paid features.
- **ADR-003:** GitHub access via a **fine-grained personal access token**: Contents read/write on this repo only, ≤ 90-day expiry.
- **ADR-004:** Sign-in with **Supabase Auth** (email + password, Google, PKCE); the shared password gate is superseded. The browser sends `Authorization: Bearer <access_token>`; no auth cookies.
- **ADR-005:** Roles `user` / `super_admin` in `public.profiles` with RLS, read live on every request. The console needs `super_admin` + `aal2` (TOTP); every Approve also needs a step-up TOTP ≤ 10 min old.
- **ADR-006:** Supabase **publishable key only**. Never the secret key, `service_role` key or JWT secret, even as an option.

## The team
Defined in `.claude/agents/` (one file per agent) with their playbooks in `.claude/skills/<skill>/SKILL.md`. Each agent's `skills:` field preloads its skills. Roster, one-line jobs and the skill-sharing map: `docs/expert-roster.md`. Models, names and personalities: `docs/agent-brains.md`.

Each agent also has its own **knowledge folder**, `knowledge/<agent-name>/`: `docs/` holds reference notes taken from the official documentation (each with its source link) and `examples/` holds small worked examples (code examples were run to prove they work). Every agent reads its whole knowledge folder before answering and prefers it over memory.

| Agent | Role |
|-------|------|
| `orchestrator` (**Rowan**) | Runs the team, dispatches experts, routes hand-offs, brings changes to the lead |
| `meta-agent` (**Ada**) | Builds and improves agents and skills |
| `software-architect` (**Arden**) | Architecture, data model, ADRs |
| `api-integration-expert` (**Piper**) | eCFR, openFDA, USITC DataWeb, HTS proxies |
| `pwa-mobile-expert` (**Kit**) | Installability, service worker, offline, mobile quirks |
| `security-expert` (**Quinn**) | Threat model and mandatory security review |
| `agent-console-engineer` (**Ezra**) | Console back end: Claude API, step-loop jobs, proposals, Approve → GitHub commit |
| `ui-designer-apple-liquid-glass` (**Sable**) | Apple Liquid Glass visual design |
| `ux-designer-apple-hig` (**Wren**) | Apple HIG flows and interaction |
| `ui-designer-android-material` (**Indigo**) | Material 3 visual design |
| `ux-designer-android-material` (**Remy**) | Android flows and interaction |
| `qa-engineer` (**Tess**) | Tests, accessibility and security testing, release sign-off |
| `netlify-engineer` (**Nova**) | Netlify config, env vars, Blobs, deploys, rollback |
| `regulatory-affairs-specialist` (**Margot**) | Country rule packs and export document packs |
| `frontend-engineer` (**Felix**) | Builds the platform-adaptive front end and document output |
| `supabase-auth-engineer` (**Sloane**) | Supabase Auth flows, token and role checks, MFA and step-up, `profiles` RLS migration |

## How the team works
1. **The orchestrator runs the team.** For any multi-step goal, start it as the session agent so it can dispatch experts:
   ```bash
   claude --agent orchestrator
   ```
   (Background subagents can't spawn subagents, so the orchestrator must be the main session agent. If a session isn't running as the orchestrator, the main session follows the same rules itself: plan waves, dispatch experts, route hand-offs.)
2. **Experts run in parallel.** The orchestrator splits work into waves of independent tasks and launches all experts in a wave at once (one Agent call per expert, in the same message). It only runs tasks one after another when one needs another's output or both would edit the same file.
3. **Agents hand work to each other only through the orchestrator.** Experts can't spawn agents (`disallowedTools: Agent`). When an expert finds work for someone else, it lists it under `NEEDS` in its hand-off block (skill `handoff-protocol`), and the orchestrator routes it with the needed context.
4. **Reviews:** `security-expert` reviews anything touching auth (Supabase Auth, roles, RLS), secrets, the GitHub token, the path allow-list, CSP, the service worker or the Agent Console. `qa-engineer` signs off releases. The project lead approves what ships.

## Rules for everyone
- Never put secrets in the repo, docs, commits, logs or chat. Secrets live only in Netlify env vars (Functions scope).
- Claude and GitHub are called only from Netlify Functions, never from the browser.
- Supabase: only the project URL and the **publishable** key, by env var name (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`). Never a secret or `service_role` key or the JWT secret; never commit the key value.
- Every Function except `GET /api/health` checks the token (`requireUser`) and the live role (`requireRole`) on every request. Console endpoints need `super_admin` + `aal2`; Approve adds a getUser call and step-up TOTP. Page guards are UX only.
- `supabase/migrations/**` is written in reviewed sessions and applied **by the owner** only. Agents never apply migrations, run SQL or change settings on the live Supabase project.
- Regulatory content is research, not legal advice: every requirement carries a source and a `last_verified` date and is signed off by the human QA lead. Mark unconfirmed facts **[verify]**.
- Agents propose; humans approve. The Console path allow-list is enforced in code (`docs/07-agent-console-security.md`). Changes to `.claude/**`, `netlify/**`, `supabase/**`, `netlify.toml`, `.github/**`, `package.json` and `public/sw.js` are made only in reviewed sessions, never through Console Approve.
- When agents, skills or the roster change, `meta-agent` keeps `docs/expert-roster.md`, the `skills:` lists and `.claude/skills/` in sync.
