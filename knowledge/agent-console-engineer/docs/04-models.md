Source: https://platform.claude.com/docs/en/about-claude/models/overview
Read on: 2026-12-12 (in full)

# Models for the Console
| API ID (= alias) | Context / max output | Docs say | Console use |
|---|---|---|---|
| `claude-fable-5-2` | 1M / 128K | "demanding reasoning and long-horizon agentic work" | not used by default (cost) |
| `claude-opus-5-5` | 1M / 128K | "long-running agentic coding and knowledge work"; "start with Claude Opus 5.5" if unsure | agents with `model: opus` (Rowan, Ada, Arden, Quinn, Ezra, Margot) |
| `claude-sonnet-5-5` | 1M / 128K | "The best combination of speed and intelligence" | agents with `model: sonnet` |
| `claude-haiku-5-5` | 1M / 128K | "high-volume, latency-sensitive tasks such as classification, extraction, and routing" | cheap helpers (e.g. a title or summary), if added |

- The Console maps each agent's `model:` alias (`opus`, `sonnet`, `haiku`) to these IDs in **one** server-side table, so a model change is one reviewed edit.
- `claude-opus-4-5` is deprecated (end of life January 22, 2027). Don't use older IDs.
- Manual extended thinking isn't accepted on current models. Use adaptive thinking or none.
