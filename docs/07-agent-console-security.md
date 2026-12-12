# 07 — Agent Console security

Threat model: the site is public on the internet; the console can spend money (Claude API) and **change the live site** (GitHub commits). The main risks are an attacker reaching the console, a leaked secret, an agent tricked by prompt injection (regulatory text, API data, user-pasted documents) into proposing a malicious change, and runaway cost.

## 1. Password gate
- One shared password for v1 (named users later). Store only a **hash** in env var `APP_PASSWORD_HASH` (scrypt via `node:crypto`, or argon2id). Compare with `crypto.timingSafeEqual`.
- On success, issue a session cookie: value = `base64url(payload).HMAC-SHA256(SESSION_SECRET)` where payload = `{sid, exp}`; flags `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800` (8 h).
- **Every** `/api/agents/*`, `/api/jobs/*`, `/api/proposals/*`, `/api/audit` function verifies the cookie first (a shared `requireSession(req)` helper). The static console page itself holds no secrets, so gating the API is what matters.
- Login rate limit: 5 attempts / 15 min per IP, then 15 min lockout (counter in Blobs `ratelimit`, strong consistency). Log failures to `audit`.
- Accessibility rule (WCAG 2.2, 3.3.8): allow paste and password managers; `autocomplete="current-password"`.
- Netlify's site-wide password protection is a paid feature; on the Free plan ([ADR-002](decisions.md)) this gate is the only one. Netlify Identity is deprecated; don't build on it.
- Rotate: change `APP_PASSWORD_HASH` or `SESSION_SECRET` in Netlify, then redeploy. Rotating `SESSION_SECRET` logs everyone out.

## 2. CSRF and origin
- `SameSite=Strict` cookie, **plus** state-changing endpoints require `POST`, `Content-Type: application/json`, and an `Origin` header equal to the site URL (`process.env.URL`). Reject otherwise.
- Approve requires the `contentHash` the user saw in the body (binds the click to the exact change).

## 3. Fine-grained GitHub token (least privilege)
- **Fine-grained personal access token**, resource owner = the repo owner, **Repository access: Only select repositories → `jfoltz34/Finalizationinator`**.
- Repository permissions: **Contents: Read and write** (Metadata: read is automatic). Nothing else ([ADR-003](decisions.md)): no Actions, no Workflows, no Administration, no Secrets.
- **Expiration** ≤ 90 days, with a calendar reminder. Store as `GITHUB_TOKEN` (Functions scope, secret). Use a **different token, or none, for Deploy Previews**.
- **Decided: fine-grained PAT** ([ADR-003](decisions.md)). Upgrade path if needed later: a **GitHub App** installed only on this repo, with contents:write. It issues short-lived (1 h) installation tokens, has its own identity in commits, and isn't tied to a person.
- Branch protection on `main`: Approve pushes straight to `main` ([ADR-001](decisions.md)), so **don't require pull requests**; do block force pushes and deletion (our code never force-pushes).

## 4. Path allow-list (enforced server-side at proposal **and** at approve time)
```js
const ALLOW = ["data/rules/**", "src/**", "public/**", "docs/**", "tests/**"];
const DENY  = [".github/**", ".claude/**", "netlify.toml", "netlify/**", "scripts/**",
               "package.json", "package-lock.json", "**/package.json", "**/.env*", "**/*.pem", "**/*.key",
               "public/sw.js", "public/_headers", "public/_redirects", "**/.git", "**/.git/**"];
```
- Normalize first: reject absolute paths, `..`, backslashes, `//`, NUL, URL-encoded separators, symlinks (mode `120000`), anything not matching `^[A-Za-z0-9._/-]+$`.
- **Deny wins** over allow. Workflow files (`.github/workflows`) would let a change execute code with repo secrets; function code and `netlify.toml` control the server; `.claude/**` changes the agents themselves; `package.json` could add a malicious dependency or build script. Changes there stay **human-only** (done in a normal PR by a developer).
- Why `public/sw.js` is denied: a malicious service worker persists on users' devices even after a revert.
- Why `public/_headers` and `public/_redirects` are denied: Netlify reads them from the publish directory, so they could weaken the CSP or add proxy rewrites **[verify]**. Any `.git` segment and nested `package.json` files are denied too. (Added 2026-12-12 from security-expert's allow-list example, `knowledge/security-expert/examples/02-path-allowlist/`.)
- Limits: ≤ 10 files, ≤ 200 KB per file, ≤ 500 KB total, text files only (UTF-8, no binary), JSON files must parse, rule packs must pass their JSON Schema.
- The diff shown to the user is generated **server-side** from the stored proposal, not supplied by the model.

## 4a. Deploy contexts share Blobs
Netlify Blobs stores are site-wide: production, Deploy Previews and branch deploys see the same `jobs`, `proposals`, `audit` and `ratelimit` stores. Prefix every key with the deploy context (or use a deploy-scoped store for previews), and the approve function refuses to run outside `CONTEXT === "production"`. (Found by netlify-engineer from the official `@netlify/blobs` package, 2026-12-12.)

## 5. No secrets in the browser
- Only functions read `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `APP_PASSWORD_HASH`, `SESSION_SECRET`, `OPENFDA_API_KEY`, `DATAWEB_TOKEN`.
- Nothing secret uses a `VITE_`/`PUBLIC_` prefix; Netlify secret scanning stays on so a leak fails the build.
- Functions never echo env vars, upstream error bodies, or stack traces to the client. Return a generic error plus a request id.
- Agents get **no tool that can read env vars or arbitrary files**. `read_repo_file` is limited to the allow-list (read side may be a little wider, e.g. `.claude/agents/**` read-only, never `.env`).
- CSP `connect-src 'self'`, so the browser can't be made to call third parties directly.

## 6. Rate limits and cost control
| Limit | Where | Value (start) |
|-------|-------|---------------|
| Login attempts | Blobs counter per IP | 5 / 15 min |
| Chat turns | per session | 30 / hour |
| Agent jobs | per session; global | 10 / hour; 3 concurrent |
| Approvals | per session | 10 / hour |
| Output tokens per job | in code | e.g. 32k total, max 20 tool iterations |
| Monthly spend | Claude Console workspace spend limit | hard ceiling |
- Netlify also offers declarative rate limiting in function `config` (`rateLimit: { windowLimit, windowSize, aggregateBy: ["ip", "domain"] }`) **[verify plan availability]**. Use it as a first layer, Blobs counters as the second.

## 7. Prompt injection and agent safety
- Everything from eCFR/openFDA/HTS/DataWeb, uploaded documents and repo files is **data, not instructions**. Wrap it in delimited blocks and tell the agent so in its system prompt.
- Agents can only **propose**; a human approves. The allow-list and deny-list are code, not prompt.
- Show a warning badge on proposals touching `src/**` or `public/**` (executable code) versus `data/**` and `docs/**` (content).
- Scan proposed content for obvious red flags (new `<script src=` to foreign domains, `eval(`, `fetch(` to non-self origins, base64 blobs, keys matching secret patterns) and require a second confirmation if any are found.

## 8. Audit and recovery
- Append-only audit events in Blobs (`audit/<ISO-time>-<id>`): login success/failure, chat/job start (agent, model, tokens), proposal created, approve/reject (with content hash, commit SHA).
- Commit message trailer: `Agent: <name>`, `Proposal: <id>`, `Approved-by: console-session <sid>`.
- Recovery: Netlify "publish previous deploy" (instant), then `git revert` the commit.
