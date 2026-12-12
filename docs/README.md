# Research docs: Supplement Export QA PWA

**Product:** an installable, mobile-friendly web app (PWA) on Netlify for the **QA department of a dietary-supplement manufacturer in Tampa, Florida**. For each product (gummies, hard capsules, softgels) and destination (EU/Europe and Asia), it compiles the **standard export documentation pack** and the **Ministry of Health / regulator requirements**. It pulls US law and data from the **eCFR, openFDA, USITC DataWeb and HTS APIs**, and includes an **Agent Console** where a team of Claude agents (defined in `.claude/agents/`) can be chatted with and can propose changes that are committed only after human approval.

These docs are context for the expert agents that will build and run the app. Compiled 2026-12-11; auth and app contract added 2026-12-12 (docs 11–13, ADR-004–006).

| # | Topic | File |
|---|-------|------|
| 01 | Regulations for exporting supplements to Europe & Asia (by country, by dosage form), and the document pack | [01-regulations-supplement-export.md](01-regulations-supplement-export.md) |
| 02 | Data APIs: eCFR, openFDA, USITC DataWeb, HTS (endpoints, keys, limits) | [02-data-apis.md](02-data-apis.md) |
| 03 | PWA installability on iPhone & Android; when to use Capacitor | [03-pwa-installability.md](03-pwa-installability.md) |
| 04 | Architecture: static Netlify site + Functions, env vars, Blobs, limits, deploys | [04-netlify-architecture.md](04-netlify-architecture.md) |
| 05 | Claude API: Messages, models, tool use, streaming, errors | [05-claude-api.md](05-claude-api.md) |
| 06 | Agent Console: agent list, chat, proposals, Approve → commit → redeploy (super_admin + MFA only; endpoint shapes are in 13) | [06-agent-console.md](06-agent-console.md) |
| 07 | Agent Console security: Supabase Auth tokens checked on every request, super_admin + aal2, fine-grained token, path allow-list, no browser secrets, CSP, rate limits (the password gate is retired, [ADR-004](decisions.md)) | [07-agent-console-security.md](07-agent-console-security.md) |
| 08 | Long agent jobs within Netlify time limits (background functions + Blobs + polling) | [08-long-running-agent-jobs.md](08-long-running-agent-jobs.md) |
| 09 | GitHub REST: committing approved changes with a fine-grained PAT | [09-github-commits.md](09-github-commits.md) |
| 10 | Testing and accessibility (WCAG 2.2 AA) | [10-testing-and-accessibility.md](10-testing-and-accessibility.md) |
| 11 | Supabase Auth design: sign-in flows and redirect URLs, the `profiles` migration, `requireUser`/`requireRole`, super_admin assignment runbook and log, MFA enrolment, owner dashboard checklist | [11-supabase-auth.md](11-supabase-auth.md) |
| 12 | Build plan and **as-run record**: waves, owners, hand-off map, review pairs, plan-vs-built deltas, lead decisions, deferred items | [12-build-plan.md](12-build-plan.md) |
| 13 | **App contract (single source of truth):** page map, every `/api/*` route with auth level and JSON shapes, error codes, chat SSE events, stored records, `_lib/auth.mts` interface, `resources.json` schema, env vars | [13-app-contract.md](13-app-contract.md) |
| — | Decisions (ADR log): straight-to-main approvals, Netlify Free plan, fine-grained PAT, Supabase Auth, roles/RLS/MFA, publishable key only, lead decisions D1–D27 | [decisions.md](decisions.md) |
| — | Agent brains: model, name, personality and knowledge folder for each agent | [agent-brains.md](agent-brains.md) |
| — | Expert roster: the agent team, one-line jobs, shared skills | [expert-roster.md](expert-roster.md) |

## Key findings and decisions
1. **Not all APIs are key-free.** USITC **DataWeb requires an account and an API token that expires every 6 months**. **openFDA** works without a key but is capped at **1,000 requests/day per IP**. Netlify Functions share IPs, so get a free key. eCFR and HTS need no key.
2. **None of the four APIs cover foreign Ministry of Health rules.** EU and Asian requirements must be curated as versioned **rule packs** (`data/rules/*.json`), each with a source and a last-verified date, and signed off by QA.
3. Common traps for US-made gummies and capsules: **titanium dioxide (E171) banned in the EU**, US structure/function claims not valid abroad, gelatin (halal, BSE/TSE, EU animal-origin controls), additive positive lists in Japan/China/Korea, member-state notifications in the EU, and registration-before-sale in China, Korea (HFF), Malaysia, Thailand, Vietnam, the Philippines and Indonesia.
4. **A PWA is enough**; Capacitor only if app-store presence or native APIs become requirements. iOS has no install prompt, so show "Share → Add to Home Screen" help.
5. **Claude and GitHub are called only from Netlify Functions**; secrets only in env vars (Functions scope). Users sign in with **Supabase Auth** (email + password or Google, PKCE); the browser sends `Authorization: Bearer <access_token>` and every Function verifies it and reads the role live from `profiles` on each request. Only the Supabase **publishable** key is used; no secret or `service_role` key exists anywhere ([ADR-004–006](decisions.md), [13](13-app-contract.md)).
6. **Agents propose, humans approve.** The server re-checks a path allow-list (deny `.github/`, `.claude/`, `netlify/`, `netlify.toml`, `package.json`, `public/sw.js`) at approve time, then makes **one atomic fast-forward commit** to `main`, which triggers the Netlify redeploy.
7. **Decided (see [decisions.md](decisions.md)):** Approve commits straight to `main`; Netlify **Free** plan, so long jobs use a browser-driven step loop by default; GitHub via a **fine-grained PAT** (Contents read/write on this repo only); **Supabase Auth** replaces the shared password gate; the Agent Console is for **`super_admin` with MFA (aal2)** only, re-checked on every request and again at Approve; **publishable key only**. The managed services are Netlify, Supabase, GitHub and Anthropic; we run no servers.
8. **Long jobs (if background functions are available):** a sync function creates the job, a `-background` function (15 min) runs the tool loop and writes progress to Netlify Blobs, the UI polls. Checkpoint and re-invoke before the time limit.

## Verification status (read this)
Read from official sources on 2026-12-11: the **USITC DataWeb API guide**, the **openFDA authentication page**, the **eCFR API endpoint list**, and the **Claude API docs** (Messages, models, tool use, streaming, rate limits, errors).
**Not** readable from the research environment (network policy): MDN, Netlify docs, GitHub docs, the HTS API docs, and foreign regulators' sites. Those sections come from prior knowledge, and figures that are likely to have changed are marked **[verify]**. Before building on a **[verify]** item, check it against the linked official page.

Regulatory content is a research summary, **not legal advice**. Every requirement shown to users must link its source and be confirmed by the QA/regulatory owner.

## Official sources to check
- eCFR API: https://www.ecfr.gov/developers/documentation/api/v1
- openFDA: https://open.fda.gov/apis/ and https://open.fda.gov/apis/authentication/
- USITC DataWeb API: https://www.usitc.gov/applications/dataweb/api/dataweb_query_api.html; Swagger: https://datawebws.usitc.gov/dataweb/swagger-ui/index.html
- HTS: https://hts.usitc.gov/
- MDN PWAs: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps
- Netlify: https://docs.netlify.com/ (Functions, background functions, environment variables, Blobs, file-based configuration, build hooks)
- Claude API: https://platform.claude.com/docs/ (prompt caching: https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- Supabase Auth: https://supabase.com/docs/guides/auth, JWTs and JWKS: https://supabase.com/docs/guides/auth/jwts, signing keys: https://supabase.com/docs/guides/auth/signing-keys, API keys: https://supabase.com/docs/guides/getting-started/api-keys, RLS: https://supabase.com/docs/guides/database/postgres/row-level-security, MFA: https://supabase.com/docs/guides/auth/auth-mfa, redirect URLs: https://supabase.com/docs/guides/auth/redirect-urls, Google sign-in: https://supabase.com/docs/guides/auth/social-sign-in/auth-google, supabase-js auth reference: https://supabase.com/docs/reference/javascript/auth-api **[verify]** (not found in the docs index; per-method pages such as https://supabase.com/docs/reference/javascript/auth-signinwithpassword exist). (The Supabase URLs were checked against the docs index in [11 §11](11-supabase-auth.md) on 2026-12-12; only the supabase-js reference above and the prompt-caching URL remain **[verify]**.)
- GitHub REST: https://docs.github.com/en/rest/repos/contents, https://docs.github.com/en/rest/git, https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
- EU law: https://eur-lex.europa.eu/ (Dir. 2002/46/EC, Reg. 1169/2011, 1924/2006, 1925/2006, 1333/2008, 2015/2283, 2023/915, 2022/63)
- Regulators: SAMR & GACC (China), MHLW & CAA (Japan), MFDS (Korea), TFDA (Taiwan), HSA (Singapore), NPRA (Malaysia), Thai FDA, Vietnam Food Administration, FDA Philippines, BPOM (Indonesia), FSSAI (India), CFS (Hong Kong)
