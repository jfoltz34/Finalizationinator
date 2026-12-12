# Example 01: roster validator

**Goal:** catch drift between `.claude/agents/*.md`, `.claude/skills/*/SKILL.md` and `docs/expert-roster.md` before it ships.

**What it checks** (rules from [docs/01](../../docs/01-subagents.md) and [02](../../docs/02-skills.md)):
- Every agent has `name` (matching its file name), `description` and a valid `model`, `color`, `effort` and `memory` value.
- Unknown front-matter fields are flagged, because Claude Code ignores them silently (a typo such as `skill:` would otherwise fail without notice). `personality` is allowed for the Console.
- Every `skills:` entry exists in `.claude/skills/`, and each agent has 32 skills or fewer.
- The skill `name` matches its folder, and description plus `when_to_use` is 1,536 characters or fewer.
- Every expert has `disallowedTools: Agent` and does not list `Agent` in `tools`; every agent has a system-prompt body; no skill is orphaned.
- Skill folder names follow the Agent Skills naming rules, and a SKILL.md is 500 lines or fewer.
- Every agent and skill appears in the roster, and the roster names nothing that doesn't exist.

**Run:** `npm install && npm run validate` (or `node validate-agents.mjs <repoRoot>`). Exit code 1 on errors; warnings never fail the run.

**Verified** (orchestrator, 2026-12-12, Node 22.23.5) on the real repo after the brains change:
```
agents: 15, skills: 49
OK: 0 errors, 0 warning(s)
```
