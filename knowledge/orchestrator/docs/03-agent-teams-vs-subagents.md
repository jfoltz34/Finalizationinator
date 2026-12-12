Source: https://code.claude.com/docs/en/agent-teams
Read from: https://code.claude.com/docs/en/agent-teams (WebFetch) and https://code.claude.com/docs/en/agent-teams.md (curl)
Read on: 2026-12-12

# 03 Agent teams vs subagents: which one this team uses

**Answer:** we run as **subagents** dispatched by a main-session orchestrator. Agent teams are experimental and conflict with our "all hand-offs through the orchestrator" rule. Keep `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS` unset (or `0`).

## What agent teams are
- Experimental, **off by default**; enable with `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` (env or settings `env`).
- One lead session plus teammates (separate Claude Code instances), a **shared task list** (pending / in progress / completed, with dependencies; claiming uses file locks) and a **mailbox** per agent (`~/.claude/teams/{team}/inboxes/{agent}.json`).
- Teammates **message each other directly**, and the user can talk to any teammate.

| | Subagents | Agent teams |
|--|--|--|
| Communication | report to the caller | teammates message each other |
| Coordination | main agent manages all work | shared task list + self-claiming |
| Best for | focused tasks where only the result matters | work needing discussion and challenge |
| Tokens | lower (summaries return) | higher (each teammate is a full instance) |

## Why not teams for us
- Our rule is that experts never call each other; teams are built for direct messaging. With teams on, **a subagent Claude names launches as a teammate**, so teams can form without being asked. Leaving the flag off avoids that.
- Teammates **do not get the definition's `skills`** ("Claude Code doesn't apply the definition's `skills` to a teammate"). Our experts' knowledge lives in preloaded skills, so as teammates they would lose it.
- Limitations: no `/resume` of in-process teammates, task status can lag, one team per session, **no nested teams**, lead is fixed, no per-teammate permission mode at spawn (teammates start in the lead's mode, including bypass).
- Teammate permission prompts surface in the lead session, like background subagents.

## Lessons that transfer to our subagent waves
- **Avoid file conflicts:** "Two teammates editing the same file leads to overwrites. Break the work so each teammate owns a different set of files." Same rule for a wave; see `examples/01-wave-plan-agent-console-mvp/check-wave-conflicts.mjs`.
- **Team size:** start with 3-5; "Three focused teammates often outperform five scattered ones." Prefer small waves of truly independent tasks over maxing out parallelism.
- **Task sizing:** self-contained units with a clear deliverable (a function, a test file, a review); too small wastes coordination, too large runs too long without check-ins.
- **Give enough context:** spawned agents do not inherit the lead's history; put task-specific details in the prompt.
- **Wait for the workers:** the lead sometimes starts implementing itself; tell it to wait. For us: the orchestrator never does specialist work.
- **Start with research and review**, which parallelize well; parallel implementation needs clean file ownership.
- Quality gates in teams use hooks (`TeammateIdle`, `TaskCreated`, `TaskCompleted`, exit code 2). Our equivalent is the reviewer step plus `qa-engineer` sign-off.
