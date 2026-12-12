Source: https://github.com/netlify/cli/blob/main/docs/commands/env.md and https://github.com/netlify/build/tree/main/packages/config
Read from: https://raw.githubusercontent.com/netlify/cli/main/docs/commands/env.md; `@netlify/config` 25.9.0 README (`env` return value) and `lib/context.js`
Read on: 2026-12-12

# Environment variables: contexts, scopes, secrets

## What the CLI documents
- **Contexts**: `production`, `deploy-preview`, `branch-deploy`, `dev`, or `branch:<name>`. `env:set VAR value --context production deploy-preview` sets for several contexts; with no `--context`, "set in all contexts and scopes".
- **Scopes**: `builds`, `functions`, `post-processing`, `runtime`. `env:set VAR value --scope builds functions`. `env:list/get --scope any` lists regardless of scope.
- **Secret flag**: `--secret` "Indicate whether the environment variable value can be read again." `netlify env:set VAR --secret` converts an existing variable to a secret.
- `env:get`/`env:list` show "resolved" values, "includes netlify.toml", so a value in `netlify.toml` can shadow one set in the UI. `@netlify/config` reports each variable's `sources`: `general`, `account`, `ui` (site UI), `configFile` (netlify.toml).
- `env:import <file>` merges a `.env` file; `--replace-existing` replaces all. Never import a file containing production secrets from a shared machine.

## Mapping to ADR-003 and secrets-management
| Need | Command shape (dummy values) |
|------|------------------------------|
| Production-only GitHub token, functions scope, unreadable | `netlify env:set GITHUB_TOKEN <value> --context production --scope functions --secret` |
| Claude key, all contexts but functions only | `netlify env:set ANTHROPIC_API_KEY <value> --scope functions --secret` |
| Verify a preview has NO token | `netlify env:get GITHUB_TOKEN --context deploy-preview` should be empty |
| Verify scope | `netlify env:list --scope functions --context production --plain` (prints values for non-secret vars; do not paste output into chat) |

Passing the value on the command line leaves it in shell history; prefer the UI or `env:import` from a temp file that is deleted, or an interactive prompt if the CLI offers one **[verify]**.

## Defence in depth in code (already in our skill)
The approve function checks `context.deploy.context === "production"` (see 01) in addition to relying on the variable not being set elsewhere, because **which of these options the Free plan allows is not in the sources read** (gap G3 in 07).
