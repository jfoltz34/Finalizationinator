Source: https://www.anthropic.com/research/building-effective-agents (Anthropic engineering article; not a docs page)
Read from: https://www.anthropic.com/engineering/building-effective-agents (curl, redirected to /research/...)
Also: https://platform.claude.com/docs/en/managed-agents/multiagent-orchestration (read from the `.md` URL with curl)
Also: https://code.claude.com/docs/en/agent-sdk/subagents (platform.claude.com/docs/en/agent-sdk/subagents redirects here; read from the `.md` URL)
Read on: 2026-12-12

# 04 Orchestration patterns and when to use each

## The patterns (Building effective agents)
| Pattern | What it is | Use in this team |
|--|--|--|
| Prompt chaining | fixed sequence, each step uses the previous output, with programmatic "gates" between steps | wave → reviews → sign-off → Approve; the gates are the conflict check, security review, QA sign-off |
| Routing | classify input, send to a specialist | routing each `NEEDS` line to its owner (roster §3) |
| Parallelization: sectioning | independent subtasks in parallel | a wave: disjoint files, one owner each |
| Parallelization: voting | same task several times for confidence | optional: two security passes (threat model + test-based) on Approve path changes |
| Orchestrator-workers | central LLM breaks down a task it could not pre-plan, delegates, synthesizes | the orchestrator role itself; subtasks are decided from the goal, not hard-coded |
| Evaluator-optimizer | generator plus evaluator loop with clear criteria | expert ↔ reviewer loop (resume the expert with the review findings) |

Key advice quoted from the article: "find the simplest solution possible, and only increase complexity when needed"; "consider adding complexity only when it demonstrably improves outcomes". Agents need "ground truth" from the environment at each step and stopping conditions (max iterations). Three principles: simplicity, **transparency** (show planning steps; our visible task list), and a carefully designed agent-computer interface (our brief and hand-off block).

Practical reading for us: do not dispatch five experts when one can do it. A one-file docs fix goes to one owner and one reviewer.

## When multi-agent fits (Managed Agents doc)
- Good fits: **parallelization** (fan out independent subtasks, synthesize), **specialization** (domain-focused prompts and tools, e.g. a security agent), **escalation** (consult a more capable model for a hard subset).
- In Managed Agents, delegation is **one level deep** and a session has at most 25 child threads; a subagent's thread persists so the coordinator can send follow-ups. Same idea as resuming via `SendMessage` in Claude Code. (This is the API product, not Claude Code; numbers do not apply to our CLI team.)
- The doc links a blog post "when to use multiagent systems (and when not to)"; not read **[gap]**.

## Agent SDK facts relevant to us (if the Console ever runs SDK agents)
- `AgentDefinition` fields: `description`, `prompt` (required); `tools`, `disallowedTools`, `model`, `skills`, `memory`, `mcpServers`, `initialPrompt`, `maxTurns`, `autoCompactWindow`, `background`, `omitClaudeMd`, `effort`, `permissionMode`.
- "The only content you pass from parent to subagent is the Agent tool's prompt string, so include any file paths, error messages, or decisions the subagent needs directly in that prompt." This is the reason our briefs are self-contained.
- Default: a spawned subagent runs in the background (`status: "async_launched"`); Claude waits when its next action needs the report (`status: "completed"`).
- Caps: depth `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` (default 3), concurrency `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` (at least 20), spend `maxBudgetUsd` (no default limit; at the cap: `Budget limit reached`, result subtype `error_max_budget_usd`).
- Note: the deployed Agent Console does **not** use Claude Code subagents. It calls the Messages API from Netlify Functions with a bounded step loop (ADR-002, `docs/08-long-running-agent-jobs.md`). These SDK notes are background only.

## Common subagent patterns (Claude Code docs)
- **Isolate high-volume operations** (test runs, logs, doc fetches) so only a summary returns.
- **Run parallel research** across independent areas.
- **Chain subagents**: "use the code-reviewer subagent to find performance issues, then use the optimizer subagent to fix them"; the parent passes relevant context between them. This is exactly our routing role.
- Use the **main conversation** instead when the task needs back-and-forth, phases share lots of context, or it is a quick targeted change.
