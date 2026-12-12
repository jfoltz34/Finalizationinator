# Knowledge: agent-console-engineer (Ezra)

Notes from the official Claude API and GitHub REST documentation, plus worked examples that were run. Read all of it before answering; prefer it over memory. Also read `docs/06`–`09` and `docs/decisions.md` in the repo.

## Docs
| File | Summary | Source |
|------|---------|--------|
| [01-messages-api-and-errors.md](docs/01-messages-api-and-errors.md) | Request and response, stop reasons, error types, SDK retries, 529, spend-cap 429 | platform.claude.com api/messages, api/errors, handling-stop-reasons |
| [02-streaming.md](docs/02-streaming.md) | SSE event order, deltas, cumulative usage, mid-stream errors | platform.claude.com streaming |
| [03-tool-use.md](docs/03-tool-use.md) | Tool definitions, `tool_choice` limits on current models, result rules, parallel calls | platform.claude.com tool-use pages |
| [04-models.md](docs/04-models.md) | Current model IDs, limits, which to use | platform.claude.com models overview |
| [05-github-git-database-commits.md](docs/05-github-git-database-commits.md) | refs, commits, trees, required headers; why not the Contents API | GitHub REST docs (github/docs + OpenAPI) |
| [06-fine-grained-pat-and-rate-limits.md](docs/06-fine-grained-pat-and-rate-limits.md) | Creating a least-privilege token; rate-limit headers and back-off | GitHub docs (github/docs) |
| [07-prompt-caching.md](docs/07-prompt-caching.md) | Cache breakpoints, render order, TTL, prices, minimums, how the Console caches the system block | platform.claude.com prompt-caching (via the claude-api skill) |

## Examples (all run, Node 22.23.5)
| Example | What it shows | Result |
|---------|---------------|--------|
| [01-tool-use-loop](examples/01-tool-use-loop/) | Tool loop with the official SDK against a strict mock | 9/9 pass |
| [02-sse-stream-parser](examples/02-sse-stream-parser/) | Stream folding; cross-checked with the SDK | 9/9 pass (2 bugs fixed) |
| [03-atomic-commit](examples/03-atomic-commit/) | Approve → one fast-forward commit, or nothing | 8/8 pass |

## Gaps
- `anthropic-version` value and the Messages reference's required fields: the page is very long and was only partly read **[verify]**. The SDK sets the header.
- The GitHub fine-grained permissions table and the authenticated rate-limit numbers come from generated or reusable content that wasn't rendered **[verify]**.
- The current `X-GitHub-Api-Version` **[verify]**.

*The agent-console-engineer agent stopped at its usage limit after drafting examples 01–02 in scratch. The orchestrator moved them in, fixed the two bugs that verification found, wrote example 03 and all docs (Claude pages read 2026-12-12; GitHub pages from the official github/docs repo and OpenAPI description), and re-ran every test.*
