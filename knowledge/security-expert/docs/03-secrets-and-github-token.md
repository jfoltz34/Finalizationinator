Source: https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
Read from: https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/Secrets_Management_Cheat_Sheet.md
Source: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
Read from: https://raw.githubusercontent.com/github/docs/main/content/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens.md
Source: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/token-expiration-and-revocation
Read from: https://raw.githubusercontent.com/github/docs/main/content/authentication/keeping-your-account-and-data-secure/token-expiration-and-revocation.md
Source: https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens
Read from: https://raw.githubusercontent.com/github/docs/main/src/github-apps/data/fpt-2022-11-28/fine-grained-pat-permissions.json (the data the page renders; the .md page itself is only a shell)
Read on: 2026-12-12

# Secrets and the GitHub token

Applies to [ADR-003](../../../docs/decisions.md), [docs/07](../../../docs/07-agent-console-security.md) sections 3 and 5, skills `secrets-management`, `least-privilege-tokens`.

## Answer first
- `GITHUB_TOKEN` = fine-grained PAT, resource owner = repo owner, **Only select repositories → this repo**, **Contents: read and write** (Metadata read comes with it), nothing else, expiry ≤ 90 days.
- Do **not** grant **Workflows**. GitHub's permission data lists Workflows (write) as an *additional* permission on `PATCH /repos/{o}/{r}/git/refs/{ref}` and the contents PUT/DELETE endpoints. So without it, GitHub itself should refuse a ref update that changes `.github/workflows/**` **[verify by a sandbox test: commit a workflow file with the production-scoped token and expect 403/422]**. That is a second, platform-level wall behind our deny-list.
- Contents: write also grants `DELETE /git/refs/{ref}` (branch deletion) and ref creation. Branch protection on `main` must **block deletion and force-push** (docs/07 already says so); our code never calls delete.
- Secrets live only in Netlify env vars, Functions scope. Never in repo, client bundle, logs, chat, commit messages, or the model's context.

## What the GitHub docs say (PATs)
- Fine-grained PATs: each token is limited to one resource owner, optionally to specific repos, with fine-grained permissions. GitHub recommends them over classic tokens. A classic token "will grant access to all repositories" you can reach: never use one here.
- Creation steps include **Expiration** ("Infinite lifetimes are allowed" unless org policy blocks them: we choose ≤ 90 days), **Repository access** ("choose the minimal repository access"), **Permissions** ("choose the minimal permissions necessary").
- Every token "include[s] read-only access to all public repositories" regardless of selection. Harmless for us, but it means the token is not useless to an attacker even outside our repo.
- PATs "are intended to access GitHub resources on behalf of yourself… for long-lived integrations, you should use a GitHub App". Our upgrade path (docs/07) already names a GitHub App with 1 h installation tokens.
- Limit: 50 fine-grained tokens per user.
- Pre-filled creation URL (handy for the runbook, contains no secret): `https://github.com/settings/personal-access-tokens/new?name=QA-console-approve&description=Contents+write+for+Console+Approve&expires_in=90&contents=write` (add `target_name=<owner>` if the owner is an org). Valid `expires_in`: 1–366 or `none`; default 30.
- Revocation facts: expired tokens are revoked automatically; a token pushed to a **public** repo or gist is revoked automatically; unused for a year → revoked; anyone can report a leaked `github_pat_…` to the credential revocation API. Revoked tokens cannot be restored. Expiry/revocation shows as `oauth_authorization.destroy` in the security log.

## What the OWASP Secrets CS adds
- Least privilege per workload; separate production and development secrets. → Deploy Previews get **no** `GITHUB_TOKEN`; the approve function also checks `CONTEXT === "production"` (skill `netlify-config-deploys`).
- The CS notes environment variables can leak via process listing, child processes, crash dumps and diagnostic logs. On Netlify Functions env vars are the platform's mechanism, so: never spawn child processes, never log `process.env`, never return upstream error bodies.
- Lifecycle: generate with a CSPRNG (`SESSION_SECRET`: 32 random bytes, base64url); rotate on suspicion immediately; keep metadata (owner, purpose, scope, created, expires) in the runbook.
- **Incident order**: revoke → rotate → delete from where it leaked → review logs (who used it, when). Rewriting git history has costs; for a secret in a commit, revocation is what matters.
- Detection: secret scanning in CI before commit and on build output. Our patterns: `sk-ant-`, `github_pat_`, `ghp_`, plus every env var **name** grep on `dist/`.
- "Never be logged": mask `Authorization` headers in any request logging.

## Checklist for review of anything touching secrets
| Check | Pass condition |
|------|---------------|
| Env var names | no `VITE_`/`PUBLIC_`/`NEXT_PUBLIC_` prefix on any secret |
| Bundle | `dist/` contains no secret values and no key patterns |
| Errors | generic message + request id; no stack, no upstream body |
| Agent tools | no env read, no arbitrary file read; `read_repo_file` honours allow-list |
| Token scope | GitHub settings page shows only this repo, Contents RW, Metadata R, expiry ≤ 90 d |
| Contexts | `GITHUB_TOKEN` absent in Deploy Preview / branch deploy; approve refuses if `CONTEXT !== "production"` |
| Rotation | runbook entry with expiry date and calendar reminder |
