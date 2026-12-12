# Knowledge: orchestrator (Rowan)

Notes from the official Claude Code docs on running subagents, plus worked examples that were run. Read all of it before answering; prefer it over memory.

## Docs
| File | Summary | Source |
|------|---------|--------|
| [01-subagents-dispatch.md](docs/01-subagents-dispatch.md) | How to dispatch subagents, parallel calls in one message, briefs that stand alone | code.claude.com/docs/en/sub-agents |
| [02-nesting-resume-main-thread.md](docs/02-nesting-resume-main-thread.md) | Why the orchestrator must be the main agent (`claude --agent orchestrator`); resuming with SendMessage | code.claude.com/docs/en/sub-agents |
| [03-agent-teams-vs-subagents.md](docs/03-agent-teams-vs-subagents.md) | When agent teams vs subagents fit; avoiding file conflicts | code.claude.com/docs/en/agent-teams |
| [04-orchestration-patterns.md](docs/04-orchestration-patterns.md) | Orchestrator-workers, parallelization, evaluator-optimizer | anthropic.com/research/building-effective-agents |
| [05-settings-env-workflows.md](docs/05-settings-env-workflows.md) | `agent` setting, permissions and env vars that affect a team | code.claude.com/docs/en/settings |
| [06-orchestrator-runbook.md](docs/06-orchestrator-runbook.md) | This team's runbook: waves, hand-offs, reviews, lead approval | Built from docs 01–05 and CLAUDE.md |

## Examples (all run, Node v22.23.5)
| Example | What it shows | Result |
|---------|---------------|--------|
| [01-wave-plan-agent-console-mvp](examples/01-wave-plan-agent-console-mvp/) | 6-wave plan with no file conflicts, and its checker | 6/6 pass; plan OK; draft gives 8 errors |
| [02-handoff-routing](examples/02-handoff-routing/) | Turning NEEDS lines into routed tasks and lead decisions | 4/4 pass |
| [03-approve-signoff-record](examples/03-approve-signoff-record/) | The last gate before an Approve commit to `main` | 4/4 pass |

*Docs and example 01 were written by the orchestrator agent before it stopped at its usage limit. Examples 02–03 and this index were written by the main session acting as orchestrator.*
