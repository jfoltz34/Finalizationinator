---
name: secrets-management
description: Keep secrets in Netlify env vars and out of the browser, repo, logs and agent context. Use when adding a key, touching env vars, or reviewing for leaks.
---
# Secrets management

Secrets: `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `INTERNAL_SECRET` (only if background functions are built), `OPENFDA_API_KEY`, `DATAWEB_TOKEN`.

Public, not secret (but the key value is still never committed): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (build), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (Functions).

Never set, store or accept, even as an option ([ADR-006](../../../docs/decisions.md)): the Supabase secret key, `service_role` key and JWT secret. `FORBIDDEN_ENV_NAMES` (`SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, and the superseded `APP_PASSWORD_HASH`, `SESSION_SECRET`) fail the build if set.
- Store only in Netlify env vars, **Functions scope**, production context for `GITHUB_TOKEN`. Never in the repo, `netlify.toml`, client code, chat, or commit messages.
- Never use `VITE_`/`PUBLIC_`/`NEXT_PUBLIC_` prefixes for secrets. Keep Netlify secret scanning on; `npm run scan:dist` (part of `build`) fails on secret values and key patterns (`sk-ant-`, `sb_secret_`, `github_pat_`, `ghp_`).
- Functions never echo env values, tokens or upstream error bodies; logs redact `Authorization` headers and never log a user's access token. Tests use only dummy values (`sb_publishable_TEST_ONLY`, `test-anthropic-key`, `test-github-token`).
- Agents get no tool that reads env vars or arbitrary files.
- Rotation runbook: create new value → update env var → redeploy → revoke old. `GITHUB_TOKEN` expires in ≤ 90 days ([ADR-003](../../../docs/decisions.md)); `DATAWEB_TOKEN` every 6 months.
- If a secret leaks: revoke first, then rotate, then audit usage.
