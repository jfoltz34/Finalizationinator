Source: https://github.com/netlify/cli/tree/main/docs/commands (official CLI command reference, generated from the CLI)
Read from: https://raw.githubusercontent.com/netlify/cli/main/docs/commands/{env,dev,deploy,functions,blobs}.md (netlify-cli 27.29.0 is current on npm)
Read on: 2026-12-12

# Netlify CLI: what we use

## `netlify dev`
Local dev server "with Netlify's proxy and redirect rules". Flags worth knowing: `--port`, `--functions <dir>`, `--dir <static dir>`, `--context <ctx>` (use env var values of that deploy context; default `dev`), `--offline` (disable features needing network), `--no-open`, `--live` (public tunnel; do not use with real secrets). `dev:exec <cmd>` runs a command with the dev environment's variables (handy for scripts that need the same env).

## `netlify functions:*`
`functions:list` (shows what the CLI sees locally; "NOT the same as listing the functions that have been deployed"), `functions:serve`, `functions:build`, `functions:create --language typescript --template hello-world`, `functions:invoke <name> --payload '{...}' --querystring ...` (works while `netlify dev` runs; `--port` for the dev port).

## `netlify env:*` (details in 05)
`env:list`, `env:get`, `env:set`, `env:unset`, `env:import <file>`, `env:clone`. Flags: `--context`, `--scope`, `--secret`, `--json`, `--site`.

## `netlify deploy`
Builds locally (or `--remote` to build on Netlify) and uploads. **Draft by default; `--prod` publishes to the live site.** Related flags: `--no-build`, `--dir`, `--functions`, `--message`, `--json`, `--alias` (max 37 characters), `--prod-if-unlocked`, `--trigger` (start a normal Netlify build without uploading local files), `--env KEY=val` and `--secret-env KEY=val` ("for this deploy only. Available to deployed Functions ... not to builds"; secret values masked in UI and API), `--context`. It processes redirects and headers from `netlify.toml` or `_redirects`/`_headers`.
Project use: normal path is `git push main` (ADR-001). `netlify deploy` (draft) is useful to smoke-test a branch without touching production; `netlify deploy --prod` is a break-glass path that bypasses Git, so avoid it (Git would not match what is live). Rollback is a UI action ("Publish deploy") and is not in the CLI docs read here; **[verify]** the `netlify api` route if a scripted rollback is wanted.

## `netlify blobs:*`
`blobs:list <store> [--prefix p] [--directories] [--json] [--region r]`, `blobs:get <store> <key> [--output file]`, `blobs:set <store> <key> <value> [--input file]`, `blobs:delete <store> <key>`. Useful for inspecting `jobs`/`proposals` during incidents. Note `blobs:set` and `blobs:delete` write to the live store the CLI is linked to.

## Auth
`--auth <token>` or `NETLIFY_AUTH_TOKEN` (the @netlify/config README names this env var) and `--site` / `NETLIFY_SITE_ID`. A personal access token is a powerful credential: never in the repo or chat; store per secrets-management.
