# Knowledge: meta-agent (Ada)

Notes from the official Claude Code and Claude platform docs, plus examples that were run. Read all of it before answering; prefer it over memory.

## Docs
| File | Summary | Source |
|------|---------|--------|
| [01-subagents.md](docs/01-subagents.md) | Subagent file format, every front-matter field, `skills:` preloading, nesting limits | code.claude.com/docs/en/sub-agents |
| [02-skills.md](docs/02-skills.md) | SKILL.md format, discovery, 1,536-char description cap, progressive disclosure | code.claude.com/docs/en/skills |
| [03-memory-claude-md.md](docs/03-memory-claude-md.md) | CLAUDE.md loading order, imports, agent memory | code.claude.com/docs/en/memory |
| [04-settings-and-hooks-for-agents.md](docs/04-settings-and-hooks-for-agents.md) | `agent` setting, permissions, SubagentStart/Stop hooks (partial) | code.claude.com/docs/en/settings, /hooks |
| [05-prompting-best-practices.md](docs/05-prompting-best-practices.md) | Clear, direct prompts, XML structure, examples, tool-use guidance | platform.claude.com prompting best practices |
| [06-evals-success-criteria-and-tests.md](docs/06-evals-success-criteria-and-tests.md) | Success criteria, code-graded vs model-graded tests | platform.claude.com test-and-evaluate |

## Examples
| Example | What it shows | Result |
|---------|---------------|--------|
| [01-roster-validator](examples/01-roster-validator/) | Agents, skills and roster kept in sync | real repo: 15 agents, 49 skills, 0 errors |
| [02-model-agent-and-skill](examples/02-model-agent-and-skill/) | What a new expert and skill should look like | 0 errors |
| [03-agent-eval-regulatory](examples/03-agent-eval-regulatory/) | Eval cases and an offline grader | good 5/5, bad 0/5 |

## Gaps
- The settings reference and hooks pages were only partly read (they are very long); SubagentStart/SubagentStop payload details **[verify]**.

*This folder was started by the meta-agent, which stopped at its usage limit. The orchestrator added example 03's `package.json`, wrote the READMEs, and re-ran every example.*
