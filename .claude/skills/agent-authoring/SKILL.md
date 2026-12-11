---
name: agent-authoring
description: Write and revise Claude Code subagent files in .claude/agents and skills in .claude/skills. Use when creating, changing or reviewing an agent or skill definition.
---
# Agent and skill authoring (Claude Code)

## Subagent file: `.claude/agents/<name>.md`
- Front matter must start on line 1. Required: `name` (unique, no `:`), `description` (when to delegate).
- Useful optional fields: `model` (`opus`, `sonnet`, `haiku`, `fable`, full ID, or `inherit`), `tools` / `disallowedTools` (comma string or list), `skills` (YAML list; the **full text** of each skill is preloaded, max 32), `memory` (`project` recommended), `color` (`red|blue|green|yellow|purple|orange|pink|cyan`), `effort`, `maxTurns`.
- Unknown fields are **silently ignored**, so a typo fails quietly. Our custom `personality` field is read by the web Agent Console only.
- Body = system prompt. The agent does not see the conversation; put everything it needs in the prompt or in skills.
- Team rule: every expert has `disallowedTools: Agent` so hand-offs go through `orchestrator`.

## Skill: `.claude/skills/<name>/SKILL.md`
- `description` is what Claude matches on. Put the key use case first; description + `when_to_use` are cut at 1,536 characters.
- Keep the body short and imperative: it is preloaded into every agent that lists it, so every line costs tokens on every run. Under 500 lines; move detail to sibling files and link them.
- `disable-model-invocation: true` stops a skill from being preloaded, so never set it on a skill an agent lists.

## Checklist after any change
- Each `skills:` entry exists as a folder; no skill is orphaned; the roster (`docs/expert-roster.md`) matches.
- The YAML parses; the name is unique; the model alias is valid.
- Run the agent's evals (`agent-evaluation`).
