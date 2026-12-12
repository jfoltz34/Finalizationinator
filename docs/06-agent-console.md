# 06 — Agent Console (inside the deployed app)

The Agent Console is the `/agents/` page plus the console API routes. Access is limited to signed-in **`super_admin`** users at **`aal2`** (TOTP done), checked by the API on every request ([ADR-004/005](decisions.md)). On the Console you can:
1. **list every agent** in `.claude/agents/` with its name, model, personality and knowledge files;
2. **chat** with any agent (streamed; Claude is called only from a Netlify Function);
3. let an agent **propose code or data changes**. They are committed to GitHub **only after a super_admin clicks Approve**, and the commit to `main` triggers the Netlify redeploy ([ADR-001](decisions.md)).

**Exact shapes, error codes, auth levels, Blobs keys and env vars are in [13 — App contract](13-app-contract.md), the single source of truth.** This page explains how the Console works. Security controls: [07](07-agent-console-security.md). Long jobs: [08](08-long-running-agent-jobs.md). GitHub calls: [09](09-github-commits.md). Sign-in, MFA and roles: [11](11-supabase-auth.md).

## 1. Who can use it
| Gate | Where | What it does |
|---|---|---|
| Page guard on `/agents/` | browser (`GET /api/me`) | **UX only.** A `user` sees "This page is for super_admin" and no console data is fetched; a super_admin at `aal1` is sent to `/auth/?mode=mfa`. It protects nothing by itself. |
| `requireConsole(req)` | every console function, every request | The real gate: Bearer token verified (JWKS or getUser), role read fresh from `profiles`, `aal2` required. `401` bad/missing token, `403 forbidden_role`, `403 mfa_required` ([13 §2.2, §5](13-app-contract.md)). |
| Approve re-check | `POST /api/proposals/:id/approve` | At click time: token **plus** a getUser call, a fresh role read, `aal2` with no break-glass, and a step-up TOTP ≤ 10 min old (§5 below). |

There are no `/api/auth/*` routes and no shared password: sign-in is Supabase Auth in the browser ([ADR-004](decisions.md)).

## 2. Agent definitions and the build
Claude Code sub-agent files: YAML front matter plus a Markdown body that is the system prompt.
```markdown
---
name: regulatory-affairs-specialist
description: Country rule packs and export document packs.
model: opus              # opus | sonnet | haiku (anything else fails the build)
personality: "Margot: Exacting and candid; cites the article for every statement."
color: purple
skills:
- eu-supplement-law
- asia-supplement-regulators
---
You are the regulatory affairs specialist…
```
- `personality` and `color` are our own fields (Claude Code ignores unknown keys). No `personality` → `description` is shown.
- `scripts/build-agents.mjs` runs first in `npm run build` and writes `netlify/functions/_generated/agents.json` (gitignored; functions import it statically). For each agent it:
  1. validates the name (`^[a-z0-9]+(-[a-z0-9]+)*$`, equal to the file name) and the model alias against the one map in `netlify/functions/_lib/models.mts` (`opus` → `claude-opus-5-5`, `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`);
  2. appends the body of every listed `.claude/skills/<skill>/SKILL.md`, as Claude Code preloads them (a missing skill fails the build);
  3. appends the agent's knowledge folder `knowledge/<name>/` as text: `.md` files and `.json` files ≤ 50 KB, README first; no code, lockfiles, `package.json`, images or binaries; at most **200 KB per agent**, the file at the cap cut with a notice and later files listed as `truncated`;
  4. logs each agent's body, skills, knowledge and prompt sizes (KB and ~tokens).
- The prompt stays **server-side**. `GET /api/agents` returns only name, description, model, modelId, personality, color, skills and the knowledge file list ([13 §4.3](13-app-contract.md)).
- Because the list is built at deploy time, **adding or changing an agent is a reviewed commit and a redeploy**. `.claude/**` is on the deny-list, so it never changes through Approve.

## 3. Endpoints (all need `super_admin` + `aal2` unless noted)
| Method & path | Function | Auth level ([13 §2.2](13-app-contract.md)) | Purpose |
|---|---|---|---|
| `GET /api/health` | `health.mts` | public | `{ ok: true }` only |
| `GET /api/me` | `me.mts` | user (any role, any AAL) | `{ userId, role, aal, mfaRequired }` for page guards |
| `GET /api/agents` | `agents-list.mts` | console | list agents (no prompts) |
| `POST /api/agents/:name/chat` | `agent-chat.mts` (**streaming**) | console | one conversational turn, streamed as SSE |
| `POST /api/agents/:name/jobs` | `jobs-create.mts` | console | create a multi-step task → `{ jobId }` |
| `POST /api/jobs/:id/step` | `job-step.mts` | console | one bounded step (Free-plan step loop, [ADR-002](decisions.md)) |
| `GET /api/jobs/:id` | `job-get.mts` | console | status, events, `proposalId` |
| `GET /api/proposals/:id` | `proposal-get.mts` | console | server-made diff, rationale, red flags |
| `POST /api/proposals/:id/approve` | `proposal-approve.mts` | **approve** (stricter, §5) | re-check and **commit to `main`** |
| `POST /api/proposals/:id/reject` | `proposal-reject.mts` | console | mark rejected |
| `GET /api/audit` | `audit-list.mts` | console | audit events, newest first |

Every handler runs the same order: method → `Content-Type` + `Origin` (POST) → config → per-IP auth-failure limit → auth → per-user rate limit → body → work ([13 §2.3](13-app-contract.md)). The shared gate is `consoleGate()` in `netlify/functions/_lib/http.mts`.

## 4. Chat (`agent-chat.mts`)
- Request: `{ messages: [{ role: "user" | "assistant", content }] }`, 1–40 items, first and last from the user, ≤ 20 000 chars each, body ≤ 256 KB. Only text is kept; tool, image and other blocks from the browser are dropped. History lives in the browser's `sessionStorage`.
- One streamed Messages API call per round. The system prompt is one text block (a fixed Console preamble + agent body + skills + knowledge) with `cache_control: { type: "ephemeral" }`, so repeat turns read it from the prompt cache ([knowledge note](../knowledge/agent-console-engineer/docs/07-prompt-caching.md)). The model comes from the alias map, never from the request.
- Tools: `read_repo_file` and `propose_changes` (`_lib/tools.mts`), `tool_choice: auto`. Tools run server-side; at most **4 tool rounds** per request, then `stopReason: "tool_limit"`. Longer work uses jobs ([08](08-long-running-agent-jobs.md)).
- The browser gets our own SSE events (`text`, `tool_use`, `proposal`, then exactly one `done` or `error`), never Claude's raw stream ([13 §4.4](13-app-contract.md)). The Stop button aborts the fetch, which aborts the upstream call.
- Bounds: `max_tokens` 4096 per call, a 25 s wall clock per request **[verify the Netlify Free limit for streaming functions]**, 30 chats per hour per user.
- Outside production, chat runs only against a loopback test endpoint (`ANTHROPIC_BASE_URL`); otherwise it answers `503 config_error`, so Deploy Previews can't spend on the real key.
- Audit: `chat_start` with user id, agent and model; never prompt or reply text.

## 5. Proposals and Approve
A proposal is created only by the `propose_changes` tool. The server, not the model, sets the id, `agent`, `createdBy` (`{ userId, role }` from the verified token), `baseCommit`, `beforeSha`, the diff, red flags and `contentHash` ([13 §6.2](13-app-contract.md)). Chat proposals have `source: "chat"` and `jobId: null`. The stored `approvedBy` / `rejectedBy` are `{ userId, role, aal, at }`. There is no stored "approved" status: approval and commit happen in one request.

Approve, server side, in order (full list in [13 §4.9](13-app-contract.md) and [07 §9](07-agent-console-security.md)):
1. **Who is approving (B-6), at click time:** method, JSON `Content-Type` and `Origin`; then the token **plus a getUser call**, a **fresh `profiles.role` read** (`super_admin`), **`aal2` with no break-glass**, and a **step-up TOTP ≤ 10 min old**. A demoted or signed-out admin is refused here even if the page still shows the button.
2. Context gate (production only, or the test switch), approve rate limit, body check.
3. Load the proposal; it must be `pending` and under 24 h old; take the short `approving` lease.
4. Recompute `contentHash` and compare it with the hash the UI showed, so the human approved exactly these bytes.
5. **Re-validate every path** against the allow-list and the size/count limits (never trust proposal-time checks); red flags need a second confirmation.
6. Write the `approve_attempt` audit event (fail closed) and take the commit lock.
7. Read `main` HEAD. If it moved and a touched file changed, mark `stale` and ask the agent to re-propose.
8. One commit with all files (Git Database API, [09](09-github-commits.md)), trailers `Agent:`, `Proposal:`, `Approved-by: supabase-user <uuid>`; fast-forward `main` with `force: false`.
9. Mark `committed`, store `commitSha` and `approvedBy`, audit `approve_committed`. Netlify sees the push and redeploys.

### Decided: straight to `main` ([ADR-001](decisions.md))
Approve commits directly to `main`; there is no branch/PR/Deploy-Preview stage. Safety comes from the approve-time checks above and fast rollback (Netlify "Publish deploy" on the previous deploy, then `git revert`).

## 6. UI (owner: frontend-engineer; flows in the design docs)
- **Agent list:** cards with name, model badge (Opus/Sonnet/Haiku), personality, the knowledge file list (collapsible) and "Chat".
- **Chat:** message log (`role="log"`, `aria-live="polite"`), input, Stop button, "Run as task" toggle for multi-step work. Model text is rendered with `textContent`, never `innerHTML`.
- **Proposal review:** per file the path, allowed-path badge, executable-or-content badge, size and the server-made unified diff; the rationale; base commit SHA; Approve and Reject. Approve opens a confirm dialog: "Commit N files to main in `<repo>` and redeploy the live site." Red flags need a second confirmation.
- **After Approve:** the commit link and a link to the Netlify deploys page.
