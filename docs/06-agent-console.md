# 06 — Agent Console (inside the deployed app)

A password-protected page, `/console`, that:
1. **lists every agent** in `.claude/agents/` with its name, model and personality;
2. lets the user **chat** with any agent (Claude is called only from a Netlify Function);
3. lets an agent **propose code or data changes**, which are committed to GitHub **only after the user clicks Approve**. The commit to `main` triggers the Netlify redeploy.

Security is in [07](07-agent-console-security.md); long jobs are in [08](08-long-running-agent-jobs.md); the GitHub calls are in [09](09-github-commits.md).

## 1. Agent definitions (`.claude/agents/*.md`)
Claude Code sub-agent files: YAML front matter plus a Markdown body that is the system prompt.
```markdown
---
name: eu-regulatory-specialist
description: Checks a product against EU food-supplement law and drafts EU label text.
model: sonnet            # sonnet | opus | haiku | inherit
tools: Read, Grep        # used by Claude Code; the web console maps to its own tool set
personality: Precise, cites the regulation article for every statement, flags uncertainty.
color: blue
---
You are the EU regulatory specialist for a Tampa, FL supplement manufacturer…
```
- `personality` is **our own extra field** (Claude Code ignores unknown keys). If it is missing, show `description`.
- `scripts/build-agents.mjs` runs at build: parse front matter (`gray-matter`), validate (name `^[a-z0-9-]+$`, known model alias), write `agents.json` for the functions. The **system prompt stays server-side**; the list endpoint returns only `name`, `description`, `model`, `personality`, `color`.
- Because the list is built at deploy time, **adding an agent is itself a commit → redeploy**, the same approval path as any change.

## 2. Endpoints
| Method & path | Function | Purpose |
|---------------|----------|---------|
| `POST /api/auth/login` | sync | password → session cookie |
| `POST /api/auth/logout` | sync | clear cookie |
| `GET /api/agents` | sync | list agents (name, model, personality) |
| `POST /api/agents/:name/chat` | **streaming** | one conversational turn, streamed |
| `POST /api/agents/:name/jobs` | sync | create a multi-step task, returns `{jobId}` |
| `POST /api/jobs/:id/step` | sync | run one bounded agent step (Free-plan step loop, [ADR-002](decisions.md)) |
| `GET /api/jobs/:id` | sync | status, progress events, result, `proposalId` |
| `GET /api/proposals/:id` | sync | the proposed diff (files, before/after, rationale) |
| `POST /api/proposals/:id/approve` | sync | re-check and **commit to GitHub** |
| `POST /api/proposals/:id/reject` | sync | mark rejected |
| `GET /api/audit` | sync | recent audit events |

## 3. UI
- **Agent list:** cards with name, model badge (Opus/Sonnet/Haiku), personality, "Chat" button.
- **Chat:** message log (`role="log"`, `aria-live="polite"`), input, Stop button (aborts the fetch), "Run as task" toggle for multi-step work. Conversations are kept in `sessionStorage` (no long-term storage of chat content on the device).
- **Proposal review:** list of files with a unified diff per file; for each file, path, "allowed path ✓" badge and size; the agent's rationale; base commit SHA; **Approve** and **Reject** buttons. Approve opens a confirm dialog that repeats what will happen ("Commit 3 files to main in jfoltz34/Finalizationinator and redeploy the live site").
- **After Approve:** show the commit link and Netlify deploy status (optional: poll Netlify API, which would need a Netlify token, or just link to the deploys page).

## 4. Proposal object (stored in Blobs `proposals`)
```json
{
  "id": "prp_01J…",
  "agent": "eu-regulatory-specialist",
  "jobId": "job_01J…",
  "createdAt": "2026-12-11T18:00:00Z",
  "baseCommit": "e119e57…",
  "branch": "main",
  "message": "rules(eu): add TiO2 (E171) ban for capsule shells",
  "rationale": "Reg. (EU) 2022/63 …",
  "changes": [
    { "path": "data/rules/eu.json", "action": "update", "content": "…full new file…", "beforeSha": "blob-sha" }
  ],
  "contentHash": "sha256 of canonical changes[]",
  "status": "pending"          // pending | approved | committed | rejected | stale | failed
}
```

## 5. Approve flow (server side, in order)
1. Session valid; CSRF/Origin check passes; per-user approve rate limit not exceeded.
2. Load proposal; `status === "pending"`; not older than 24 h.
3. Recompute `contentHash` and compare with the hash the UI showed (sent in the request body), so the user approved exactly these bytes.
4. **Re-validate every path against the allow-list** and the size/count limits (never trust validation done at proposal time).
5. Get `main` HEAD. If it is not `baseCommit` and any touched file changed since, mark `stale` and ask the agent to re-propose.
6. Create one commit containing all files (Git Data API, see [09](09-github-commits.md)); fast-forward `main`.
7. Mark `committed`, store commit SHA; write audit event.
8. Netlify sees the push and redeploys.

### Decided: straight to `main` ([ADR-001](decisions.md))
Approve commits directly to `main`; there is no branch/PR/Deploy-Preview stage. A two-step PR flow was considered and **not chosen**. Safety comes from the approve-time checks above and fast rollback.

### Agents and skills in the web console
Claude Code preloads the skills named in an agent's `skills:` field. The web console must do the same: `scripts/build-agents.mjs` also reads `.claude/skills/<name>/SKILL.md` for each listed skill and appends the bodies to that agent's server-side system prompt. Claude Code silently ignores unknown front-matter fields, so `personality` is safe to keep.
