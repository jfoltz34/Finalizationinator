Source: https://code.claude.com/docs/en/sub-agents
Read on: 2026-12-12 (first ~100k of ~114k characters read; the tail was not read)

# Claude Code subagents: what our `.claude/agents/*.md` files can and can't do

## Answer first
- A subagent is a Markdown file with YAML front matter. Only `name` and `description` are required. **Unrecognized fields are ignored without an error**, so a typo (`skill:` for `skills:`) fails silently. Our validator ([example 01](../examples/01-roster-validator/)) flags unknown keys.
- The body is the system prompt. A non-fork subagent **does not see the parent conversation**; it gets its own prompt, the delegation message, CLAUDE.md, a git status snapshot, preloaded skills and a roster of sibling agents.
- `skills:` injects the **full text** of each skill at startup; only the **first 32 distinct names** are preloaded.

## Front matter fields (documented)
| Field | Values / meaning | Our use |
|---|---|---|
| `name` | Unique, ≤ 256 chars, no `:` (reserved for plugin scope), not starting with `-`. File name need not match. | File name = name, by convention |
| `description` | When Claude should delegate. Keep it short; "use proactively" encourages delegation. | Console shows it too |
| `tools` | Comma string or YAML list. Omitted = inherit all tools available to subagents. | Usually omitted |
| `disallowedTools` | Removed from the inherited/specified list. | **`Agent` on every expert** |
| `model` | `sonnet`, `opus`, `haiku`, `fable`, a full ID such as `claude-opus-5-5`, or `inherit` | opus for judgment roles, sonnet for building |
| `permissionMode` | `default`, `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`, `plan`, `manual` | not used |
| `maxTurns` | Cap on agentic turns; at the limit output is marked partial | not used |
| `skills` | Skills to preload (full content) | the playbook |
| `mcpServers`, `hooks` | Per-agent MCP servers and lifecycle hooks | not used |
| `memory` | `user`, `project`, `local` | `project` for orchestrator, meta-agent |
| `background` | `true` keeps it in the background | not used |
| `omitClaudeMd` | `true` skips user/project/local CLAUDE.md | never: our rules live in CLAUDE.md |
| `effort` | `low`, `medium`, `high`, `xhigh`, `max` | optional |
| `isolation` | `worktree` = temporary git worktree | optional |
| `color` | `red`, `blue`, `green`, `yellow`, `purple`, `orange`, `pink`, `cyan` | set on all |
| `initialPrompt` | First user turn when run as main agent (`--agent` / `agent` setting) | could help orchestrator |
| `autoCompactWindow`, `experimental.cacheTtl` | Advanced | not used |

`personality` is **our** field, read only by the web Agent Console; Claude Code ignores it.

## Skills preloading rules
- Full skill content is injected, not just the description. Up to the first 32 distinct names.
- `skills:` controls *preloading*, not *access*: unless `Skill` is removed, the agent can still invoke other skills.
- A skill with `disable-model-invocation: true` **can't be preloaded**. Missing or disabled skills are skipped with only a debug-log warning, so a misspelt entry fails quietly.

## Spawning and hand-offs
- By default a subagent can spawn subagents up to **three layers** below the main conversation (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`, `1` turns nesting off). To stop one agent spawning, omit `Agent` from `tools` or add it to `disallowedTools`. This is why every expert carries `disallowedTools: Agent` (CLAUDE.md, "How the team works").
- Run an agent as the main thread with `claude --agent <name>` or `"agent": "<name>"` in `.claude/settings.json` (CLI wins). Its prompt then **replaces** the default Claude Code system prompt; CLAUDE.md still loads.
- Only a main-thread agent honours `tools: Agent(worker, researcher)` as an allow-list of spawnable types; inside a subagent definition the list in parentheses is ignored. `permissions.deny` with `Agent(Explore)` blocks specific types.

## Locations and precedence
Managed settings > `--agents` CLI flag > `.claude/agents/` > `~/.claude/agents/` > plugin `agents/`. Directories are scanned recursively; `name` must be unique across subfolders.

## Memory
`memory: project` stores in `.claude/agent-memory/<agent-name>/`; the first 200 lines or 25KB of its `MEMORY.md` go into the system prompt, and Read/Write/Edit are added to tools. No effect if auto memory is off.

## Guidance worth following
- Define a subagent when you keep spawning the same worker with the same instructions, or a side task would flood the main context.
- Keep descriptions brief: Claude Code warns when combined custom-agent descriptions exceed **15,000 tokens**. Put detail in the body, which loads only when the agent runs.
- Limit tools to enforce constraints; note that `Bash` still allows file changes.
- Restate any rule the subagent must follow in the delegation prompt (it starts fresh).
- Use hooks for hard rules; prompts are guidance (see [04](04-settings-and-hooks-for-agents.md)).

## Implications for us
- Never rely on a prompt sentence for a security boundary; `disallowedTools: Agent` is the enforced boundary for hand-offs.
- Each preloaded skill costs tokens on every run of every agent that lists it: keep skills short.
