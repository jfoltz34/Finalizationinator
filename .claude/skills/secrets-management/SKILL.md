---
name: secrets-management
description: Keep secrets in Netlify env vars and out of the browser, repo, logs and agent context. Use when adding a key, touching env vars, or reviewing for leaks.
---
# Secrets management

Secrets: `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `APP_PASSWORD_HASH`, `SESSION_SECRET`, `INTERNAL_SECRET`, `OPENFDA_API_KEY`, `DATAWEB_TOKEN`.
- Store only in Netlify env vars, **Functions scope**, production context for `GITHUB_TOKEN`. Never in the repo, `netlify.toml`, client code, chat, or commit messages.
- Never use `VITE_`/`PUBLIC_`/`NEXT_PUBLIC_` prefixes for them. Keep Netlify secret scanning on; CI also greps `dist/` for each env var **name** and known key patterns (`sk-ant-`, `github_pat_`).
- Functions never echo env values or upstream error bodies; logs redact `Authorization` headers.
- Agents get no tool that reads env vars or arbitrary files.
- Rotation runbook: create new value → update env var → redeploy → revoke old. `GITHUB_TOKEN` expires in ≤ 90 days ([ADR-003](../../../docs/decisions.md)); `DATAWEB_TOKEN` every 6 months.
- If a secret leaks: revoke first, then rotate, then audit usage.
