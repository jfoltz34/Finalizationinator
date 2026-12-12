# Example 02: a model agent and skill pair

**Goal:** show what a well-formed new expert looks like: an agent (`label-claims-checker`), its own skill (`label-claims-check`), the shared `handoff-protocol` stub and a roster fixture that lists them.

**Files:** stored flat with `.agent.md` / `.SKILL.md` suffixes on purpose, so Claude Code never discovers them as real agents or skills. `check.sh` copies them into a throw-away `.claude/` layout in a temp folder and runs the example 01 validator on it.

**What to copy from it:**
- A description that says *when to use* the agent, a narrow `tools` list plus `disallowedTools: Agent`, and a fitting `model`.
- A "Before you answer" section and the hand-off block ending (`STATUS / DONE / NEEDS / RISKS`).
- A short skill body: steps and checks, with details moved to linked files.

**Verified** (orchestrator, 2026-12-12; needs example 01's `npm install` first):
```
agents: 1, skills: 2
OK: 0 errors, 0 warning(s)
```
