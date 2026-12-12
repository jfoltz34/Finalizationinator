# Knowledge: security-expert (Quinn)

Reference notes from official security documentation, plus worked examples that were run. Read all of it before answering; prefer it over memory.

## Docs
| File | Summary | Main sources |
|------|---------|--------------|
| [01-sessions-and-password-storage.md](docs/01-sessions-and-password-storage.md) | Session cookies, expiry, scrypt parameters, constant-time compare | OWASP Session Management and Password Storage cheat sheets; Node 22 `crypto` docs |
| [02-csrf-origin-and-rate-limits.md](docs/02-csrf-origin-and-rate-limits.md) | Origin and Fetch-Metadata checks, SameSite, rate limiting on Blobs | OWASP CSRF Prevention; OWASP Top 10 2025 A01, A10; `@netlify/blobs` 11.1.13 types |
| [03-secrets-and-github-token.md](docs/03-secrets-and-github-token.md) | Secret lifecycle, rotation, fine-grained PAT scoping, expiry and revocation | OWASP Secrets Management; GitHub Docs (managing PATs, token expiration, fine-grained PAT permissions data) |
| [04-csp-and-security-headers.md](docs/04-csp-and-security-headers.md) | CSP for a no-inline static PWA, other response headers | OWASP CSP and HTTP Headers cheat sheets |
| [05-path-allowlist-and-input-validation.md](docs/05-path-allowlist-and-input-validation.md) | Canonicalise-then-allow-list, traversal, upload/content checks | OWASP Path Traversal, Input Validation, File Upload cheat sheets |
| [06-prompt-injection-and-agent-approval.md](docs/06-prompt-injection-and-agent-approval.md) | Indirect prompt injection, excessive agency, human approval, unbounded consumption | OWASP LLM Prompt Injection Prevention and AI Agent Security cheat sheets; OWASP Top 10 for LLM Applications 2025 (LLM01–LLM10) |

## Examples (all run, Node 22.23.5)
| Example | What it shows | Result |
|---------|---------------|--------|
| [01-session-auth](examples/01-session-auth/) | scrypt password hash + HMAC session cookie | 10/10 pass |
| [02-path-allowlist](examples/02-path-allowlist/) | Proposal path validation, limits, content hash, red flags | 52/52 pass |
| [03-csrf-ratelimit](examples/03-csrf-ratelimit/) | Origin/content-type gate + fixed-window limiter | 16/16 pass |

`examples/01-session-auth` (and `docs/01`) is superseded by Supabase Auth ([docs/07 §1](../../docs/07-agent-console-security.md)) and kept for reference only.

## Sources read (2026-12-12)
- OWASP Cheat Sheet Series via `raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/`: Session Management, Password Storage, Cross-Site Request Forgery Prevention, Secrets Management, Content Security Policy, HTTP Headers, Input Validation, Path Traversal Prevention, File Upload, LLM Prompt Injection Prevention, AI Agent Security.
- OWASP Top 10 2025 via `raw.githubusercontent.com/OWASP/Top10/master/2025/docs/en/` (A01, A02, A03, A10).
- OWASP Top 10 for LLM Applications 2025 via `raw.githubusercontent.com/OWASP/www-project-top-10-for-large-language-model-applications/main/2_0_vulns/` (LLM01–LLM10).
- GitHub Docs via `raw.githubusercontent.com/github/docs/main/`: managing your personal access tokens; token expiration and revocation; fine-grained PAT permissions data (`fine-grained-pat-permissions.json`); Git refs and trees.
- Node.js v22 `crypto` docs via `raw.githubusercontent.com/nodejs/node/v22.x/doc/api/crypto.md`.
- `@netlify/blobs` 11.1.13 type definitions from the npm tarball.

## Gaps
- owasp.org, cheatsheetseries.owasp.org and docs.github.com were not reachable directly; their GitHub sources were read instead.
- Netlify's handling of `_headers` / `_redirects` in the publish dir (relevant to the proposed deny entries) and Netlify's rate-limit rules on the Free plan are **[verify]** (docs.netlify.com unreachable).
- The atomicity of conditional Blobs writes on the real service is **[verify]**.

*This folder was started by the security-expert agent, which stopped at its usage limit before writing the READMEs. The orchestrator wrote this index and the example READMEs from the agent's files and re-ran every test.*
