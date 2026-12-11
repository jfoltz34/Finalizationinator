---
name: netlify-config-deploys
description: Configure netlify.toml, headers, redirects, environment variables and deploys, previews and rollbacks. Use when changing Netlify settings, deploy behaviour or env vars.
---
# Netlify configuration and deploys

- `netlify.toml`: build command and `publish` dir, `[functions]` (`node_bundler = "esbuild"`, `included_files`), `/api/*` redirect if not using `config.path`, `[[headers]]` (CSP, nosniff, Referrer-Policy, Permissions-Policy; `manifest.webmanifest` → `application/manifest+json`; `sw.js` → `Cache-Control: no-cache`).
- **Deploys:** the site is linked to GitHub; **a push to `main` deploys production**. Approve commits straight to `main` ([ADR-001](../../../docs/decisions.md)), so every approval is a production deploy.
- **Rollback:** Netlify UI → Deploys → previous deploy → "Publish deploy" (instant), then `git revert` the commit so Git matches.
- **Env vars:** set with the UI or `netlify env:set`; secrets in **Functions** scope only. Production-only `GITHUB_TOKEN`; Deploy Previews get no GitHub token. On the Free plan ([ADR-002](../../../docs/decisions.md)), per-context values / secret flags may be unavailable **[verify]**: the approve function also checks `CONTEXT === "production"`.
- Keep secret scanning on. Never use `VITE_`/`PUBLIC_` prefixes for secrets.
- Free plan: watch usage (functions, bandwidth, build minutes) in the Netlify UI; one concurrent build.
