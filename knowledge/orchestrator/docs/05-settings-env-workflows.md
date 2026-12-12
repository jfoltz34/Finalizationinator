Source: https://code.claude.com/docs/en/settings
Also: https://code.claude.com/docs/en/settings-reference (read from https://code.claude.com/docs/en/settings-reference.md), https://code.claude.com/docs/en/env-vars (read from https://code.claude.com/docs/en/env-vars.md), https://code.claude.com/docs/en/common-workflows
Read on: 2026-12-12

# 05 Settings, environment variables and workflows for running the team

## Settings files and precedence (highest first)
1. Managed settings (organization) 2. Command line `--settings <json|file>` (one session) 3. `.claude/settings.local.json` (you, this project, git-ignored) 4. `.claude/settings.json` (shared, committed) 5. `~/.claude/settings.json` (you, all projects).
- List keys such as `permissions.allow` **merge** across files rather than override.
- Settings files are strict JSON (no comments, no trailing commas). Check what loaded with `/status` (`Setting sources` line); `claude doctor` lists rejected entries.
- Most edits apply without restart; `model` and `effortLevel` are read once at start.
- Committed `permissions.allow` and most `env` values wait until each person **trusts the folder**; `deny`/`ask` rules apply at once.
- Cloud sessions read the repo's `.claude/settings.json` (single-repo session) but not your user or local files.

## Keys and variables the orchestrator cares about
| Setting / variable | Effect | Our choice |
|--|--|--|
| `agent` (any settings file) / `--agent` | run the main thread as a named agent; flag wins | `claude --agent orchestrator`; optional project default `{ "agent": "orchestrator" }` **[not set in repo today]** |
| `CLAUDE_CODE_FORK_SUBAGENT` | fork mode on by default; `0` lets Claude wait for a subagent | set `0` if the orchestrator must wait for a wave's results before routing |
| `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` | `1` = always wait, no background commands | not used (we want parallel background waves) |
| `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` | running-subagent cap (default at least 20; v2.1.217+) | default is fine (waves ≤ 7) |
| `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` | nesting layers (default 3; `1` = no nesting) | experts already blocked by `disallowedTools: Agent` |
| `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS` | enables agent teams | leave off (doc 03) |
| `CLAUDE_CODE_SUBAGENT_MODEL` | default model for subagents without a `model` | unused: every agent file sets `model` |
| `permissions.deny: ["Agent(Explore)"]`, `["Agent(fork)"]` | block specific subagent types or forks | optional, to keep specialist work with named experts |
| `subagentPromptCacheTtl` | `5m` or `1h` cache for subagent requests | default |
| `cleanupPeriodDays` | transcript retention (default 30) | default |

Env vars in a settings file go under `"env": { ... }`. `permissions.defaultMode` values `auto` and `bypassPermissions` do not take effect from project or local settings.

## Workflows from "Common workflows"
- **Resume a session:** `claude --continue` (latest in this directory), `claude --resume` (picker), `/resume` in-session. Subagent transcripts survive with the session (doc 02).
- **Parallel sessions on separate checkouts:** `claude --worktree <name>` gives each session its own branch/worktree so edits do not collide. Subagents can also run with `isolation: worktree`. Under ADR-001 every worktree branch still lands on `main` only through a reviewed merge by the lead; never a second path to production.
- **Plan first:** `claude --permission-mode plan` (or Shift+Tab). Useful for the orchestrator's wave plan before any expert edits.
- **Delegate research:** "use a subagent to investigate how our auth system handles token refresh"; findings only come back.
- **Non-interactive:** `claude -p "..."` for CI or batch runs; teammates are never spawned in `-p`.
