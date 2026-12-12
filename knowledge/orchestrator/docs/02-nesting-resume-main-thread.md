Source: https://code.claude.com/docs/en/sub-agents
Read from: https://code.claude.com/docs/en/sub-agents.md (curl) and https://code.claude.com/docs/en/env-vars.md (curl)
Also: https://code.claude.com/docs/en/settings-reference (entry `agent`, read from https://code.claude.com/docs/en/settings-reference.md)
Read on: 2026-12-12

# 02 Nesting depth, resuming experts, and running as the main thread

## Running the orchestrator as the session agent
- `claude --agent orchestrator` starts the session with that agent's system prompt, tool restrictions and model. The header shows `@orchestrator`.
- A custom agent's prompt **replaces** the default Claude Code system prompt (like `--system-prompt`). CLAUDE.md and project memory still load through the normal message flow.
- Project default: `.claude/settings.json` → `{ "agent": "orchestrator" }`. Settings reference: "Run the main thread as a named subagent... Scope: Any file... Default: unset... `--agent` takes precedence over this key for one session." Our repo has **no** `.claude/settings.json` today, so the lead must pass `--agent` each time (or `meta-agent`/the lead adds the setting in a reviewed session; `.claude/**` is off the Console allow-list).
- `--agent` also honours the agent's `mcpServers`, `hooks` and `initialPrompt`. `autoCompactWindow` has **no effect** when an agent runs as the main thread.
- **`Agent(type, ...)` allow-list** works only for a main-thread agent: `tools: Agent(worker, researcher), Read, Bash` limits which subagent types it may spawn. Plain `Agent` allows all; omitting `Agent` allows none. Type lists inside a *subagent* definition are ignored. Our `orchestrator.md` has no `tools:` field, so it inherits everything including plain `Agent`. A tighter option for later: list the 14 expert names in `Agent(...)` so the orchestrator cannot spawn `general-purpose` for specialist work. **[proposal, not a decision]**

## Nesting depth (corrects a team assumption)
- Current docs: by default a subagent **can** spawn its own subagents, up to **three layers** below the main conversation (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`, default 3; `1` turns nesting off). At the limit the `Agent` tool is withheld.
- Env-vars reference: "In v2.1.217 through v2.1.218, the default was 1 ... v2.1.219 raised the default to 3."
- So CLAUDE.md's line "Background subagents can't spawn subagents" is **outdated for current versions**. What really stops our experts from spawning is `disallowedTools: Agent` (team rule). If the orchestrator is started as a subagent of another session, it *may* be able to dispatch (depth permitting), but the team rule stays: run it as the main session so the lead sees prompts and results. Routed to `meta-agent` as a NEEDS item (see README).
- In an interactive terminal, a subagent that launches background subagents waits for them before finishing; in `claude -p` / Agent SDK it waits only for foreground nested ones.
- Nested subagents run on the spawning subagent's model unless their `model` is set.

## Resuming an expert (follow-ups without re-briefing)
- Each Agent call creates a **new** instance. To continue, resume: Claude uses `SendMessage` with the agent's **ID or name** in `to`. `SendMessage` does not need agent teams.
- A resumed agent keeps its full history (tool calls, results, reasoning) and the tool set from its first run. A completed agent that receives a message resumes in the background without a new Agent call.
- When to resume vs re-dispatch for this team:
  - **Resume** when routing a reviewer's finding back to the expert who wrote the change (it already holds the context; cheaper, reuses its prompt cache).
  - **Fresh dispatch** when the work goes to a different expert, or the original context is stale (e.g. `main` moved).
- Agents you stopped yourself (`x` in `/tasks`) do not auto-resume; messages to them are refused.
- `SendMessage` refuses a name that now points to a newer agent; use the agent ID. After a restart, names from before the last compaction are lost: message by ID once (IDs are in `~/.claude/projects/{project}/{sessionId}/subagents/agent-{agentId}.meta.json`).
- Transcripts: `~/.claude/projects/{project}/{sessionId}/subagents/agent-{agentId}.jsonl`, kept `cleanupPeriodDays` (default 30). Main-conversation compaction does not touch them.
- Record each expert's agent ID in the task list so follow-ups can resume it.

## Messages from the launching agent
Docs: "A subagent treats messages from the agent that launched it as normal task direction, including mid-task course corrections ... A message from an agent doesn't count as your approval for a pending permission prompt." Matches our rule: experts follow the orchestrator's briefs, but only the lead approves releases.
