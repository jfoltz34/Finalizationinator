Source: https://code.claude.com/docs/en/settings
Source: https://code.claude.com/docs/en/settings-reference (index row for `agent` and `subagentPromptCacheTtl` only; the page is ~485k chars and was read only to 100k)
Source: https://code.claude.com/docs/en/hooks (first ~100k of ~305k chars; SubagentStart/SubagentStop detail sections not reached)
Read on: 2026-12-12

# Settings and hooks that matter for our agents

## Settings precedence (highest first)
1. Managed settings  2. Command line (`--settings`)  3. `.claude/settings.local.json`  4. `.claude/settings.json`  5. `~/.claude/settings.json`.
List keys such as `permissions.allow` **merge** across files rather than override. `deny` and `ask` rules apply immediately; committed `allow` rules wait for workspace trust.

## The `agent` setting
- Index entry: "Start sessions as a named subagent with its prompt, tools, and model", scope "Any file".
- Example (from the sub-agents page): `{ "agent": "orchestrator" }` in `.claude/settings.json`; `claude --agent orchestrator` overrides it.
- Effect: the agent's body **replaces** the Claude Code system prompt; CLAUDE.md still loads. A main-thread agent can spawn subagents, and `tools: Agent(a, b)` restricts which.
- Setting it in the repo would make every session start as `orchestrator`. Not done today; CLAUDE.md tells people to run `claude --agent orchestrator`. Changing it is a `.claude/**` change (reviewed session only).
- `subagentPromptCacheTtl` (`"5m"` or `"1h"`) sets prompt-cache lifetime for subagent requests.

## Permission rules relevant to agents
- `permissions.deny: ["Agent(Explore)"]` blocks one agent type for everyone (sub-agents page).
- `Read(./.env)` style deny rules keep secrets out of reach (settings page example).

## Hooks for subagents
- Events: `SubagentStart` ("When a subagent is spawned"), `SubagentStop` ("When a subagent finishes"). Matcher = agent type: built-ins, custom names (`code-reviewer`), or plugin-scoped regex.
- Exit code 2: `SubagentStart` cannot block (stderr shown to user); **`SubagentStop` blocks, sending the subagent back to work**. Useful to enforce "return a hand-off block" mechanically.
- Hooks from settings, managed policy and plugins also run inside subagents; tool events (`PreToolUse`, `PostToolUse`) carry `agent_id` and `agent_type`, so one `PreToolUse` hook can deny, for example, `Edit` on `netlify/**` for every expert except named ones.
- Hooks in agent front matter run only while that agent runs; a `Stop` hook there becomes `SubagentStop`. Project-agent front-matter hooks run only after workspace trust is accepted (a `-p` run doesn't count).
- `additionalContext` from `SubagentStart` is inserted before the first prompt.
- Not confirmed in what I read: a `PreToolUse` matcher on the `Agent` tool name. **[verify]**

## Implications for us
- Prompts are guidance; hooks and permissions are enforcement. Candidate hardening (needs `security-expert` review): a `SubagentStop` hook that checks the result contains `STATUS:`; a `PreToolUse` deny on `.claude/**` edits for all experts except `meta-agent`.
