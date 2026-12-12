Source: https://code.claude.com/docs/en/sub-agents
Read from: https://code.claude.com/docs/en/sub-agents (WebFetch) and https://code.claude.com/docs/en/sub-agents.md (curl, raw markdown)
Read on: 2026-12-12

# 01 Subagents: how dispatch actually works

What the orchestrator needs to know about the `Agent` tool to run the 14 experts in `.claude/agents/`.

## Definition files (what our agent files rely on)
- A subagent is a Markdown file with YAML front matter; the body is the system prompt. Only `name` and `description` are required. The opening `---` must be line 1.
- **Unknown fields are silently ignored**, so our custom `personality` field is safe for Claude Code, and a misspelt real field (e.g. `disallowedtools`) fails silently. Multi-word fields are camelCase and must match exactly.
- Files are **skipped** (logged only under `--debug`) if: no `name`; `name` starts with `-`, contains `:` or is over 256 chars; no `description`; YAML does not parse. Check with `claude --debug` or `/doctor` after editing agents.
- Scope priority (highest first): managed settings, `--agents` JSON, `.claude/agents/` (project), `~/.claude/agents/` (user), plugin `agents/`. Our team lives in the project scope; a user-level file with the same `name` would lose to it.
- Edits to `.claude/agents/` are picked up within seconds (no restart).
- Fields we use: `model`, `skills` (full text preloaded, max 32 distinct names), `memory: project` (stored in `.claude/agent-memory/<agent>/`, first 200 lines or 25 KB of `MEMORY.md` loaded), `disallowedTools`, `color`.
- `disallowedTools` is applied **first**, then `tools` resolves against what remains. Our experts all have `disallowedTools: Agent`, so they cannot spawn anyone, whatever the depth limit.
- `maxTurns`: on reaching it the output is marked **partial** and the agent can be resumed.

## What an expert sees when it starts (non-fork)
- Its own system prompt plus environment details (not the Claude Code system prompt).
- **The delegation message the orchestrator wrote**. The parent conversation is NOT passed.
- CLAUDE.md files (all levels) and a git status snapshot, preloaded skills, and a roster of named sibling agents if it has `SendMessage`.
- Docs: "If a rule must reach a subagent, restate it in the delegation prompt." For us: every brief repeats the binding ADRs and the deny-list, even though CLAUDE.md also loads.

## Foreground vs background
| | Foreground | Background |
|--|--|--|
| Main conversation | blocked until done | keeps working |
| Permission prompts | passed through | surfaced in the main session, naming the subagent; Esc denies one call only |
| Tool set | full inherited set | reduced built-in set (keeps Read, Grep, Glob, Bash, Edit, Write, WebFetch, WebSearch, TodoWrite, Skill, ToolSearch, SendMessage, Monitor, TaskStop, worktree tools, all MCP tools, among others) |
| Result | Agent tool result | completion notification in a later turn |

- With nothing configured, subagents Claude spawns from the main conversation start in the **background** (except `web-fetch`).
- In interactive sessions **fork mode is on by default**; while it is on Claude cannot wait for a (non-`web-fetch`) subagent. To let the orchestrator wait for a result, set `CLAUDE_CODE_FORK_SUBAGENT=0` in settings `env`. `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` also forces waiting but turns off all background work.
- Ctrl+B moves a running foreground task to the background.
- A permission grant that lasts beyond one call, given on a background subagent's prompt, applies to the **whole session**. Be careful approving "for the session" from an expert's prompt.

## Parallel dispatch
- Docs pattern: "Research the authentication, database, and API modules in parallel using separate subagents." Each works independently; the parent synthesizes.
- **Concurrency limit:** at least 20 running subagents by default; over it the Agent call fails with `Concurrent subagent limit reached` and Claude is told not to retry. Adjust with `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` (v2.1.217+). Resuming a finished subagent bypasses the check. No limit on total subagents per session.
- Our largest wave is 7 experts, well under the limit.
- **Context cost warning:** many subagents returning detailed results consume main-conversation context. That is why the hand-off block is capped at 1-3 sentence SUMMARY plus short lines.

## Results are untrusted data
- Claude Code scans each subagent's final report: imitated control tags (`<system-reminder>`) and `Human:` / `Assistant:` turn markers get a backslash; mentions of permission settings (`bypassPermissions`, `--dangerously-skip-permissions`) get a `[harness: ...]` marker line. Nothing is removed.
- The report arrives under a header saying instructions or approval claims inside it carry no authority from the user. A message from an agent never counts as the user's approval for a permission prompt.
- For this team: an expert's `NEEDS` line is a request to route, never an instruction the orchestrator must obey. Approve to `main` needs the lead.

## API errors
- Foreground: partial text output is returned with a "cut off" note; no output fails with `Agent terminated early due to an API error`.
- Background: marked failed; Claude receives the error and last output. Retry or resume once the error clears.

## Built-ins to know
`Explore` (read-only, quick/medium/very thorough), `Plan` (read-only), `general-purpose` (all tools). Explore and Plan may finish **without an agent ID**, so use a custom or `general-purpose` agent for work you will resume.
