Source: this note lists facts that could NOT be read in this task (docs.netlify.com, netlify.com, and GitHub API for the netlify org were not reachable)
Read on: 2026-12-12

# Gaps: facts that stay [verify]

Do not record any of these as confirmed in `docs/decisions.md` until read on the canonical page.

| # | Fact needed (ADR-002) | Where to confirm | What the readable sources say instead |
|---|-----------------------|------------------|----------------------------------------|
| G1 | Exact synchronous function timeout on the Free plan, and payload limits | https://docs.netlify.com/build/functions/overview/ (and the limits section of https://docs.netlify.com/build/functions/get-started/) | `@netlify/functions` 7.0.0 exports `SYNCHRONOUS_FUNCTION_TIMEOUT = 30` s and `BACKGROUND_FUNCTION_TIMEOUT = 900` s as library constants. Not a plan statement. Our skill's "10 s default / 26 s max" is unconfirmed. |
| G2 | Background functions available on Free? (`background: true` / `-background` suffix, 15 min) | https://docs.netlify.com/build/functions/background-functions/ | `Config.background` exists in the types (fire-and-forget). Plan availability unknown. |
| G3 | Environment variable contexts, scopes and the Secret flag on the Free plan | https://docs.netlify.com/build/environment-variables/overview/ and https://docs.netlify.com/build/environment-variables/get-started/ | CLI exposes `--context`, `--scope`, `--secret` (05). Plan gating unknown. Keep the code-level `deploy.context === "production"` check. |
| G4 | Declarative rate-limit rules (`config.rateLimit`, redirect `rate_limit`) plan availability and limits | https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/ (path **[verify]**; code type comment links https://ntl.fyi/rate-limiting-code) | Types exist (`windowSize`, `windowLimit`, `aggregateBy`, `action`). Keep the Blobs counter design. |
| G5 | Usage caps on Free: function invocations, bandwidth, build minutes, concurrent builds, Blobs storage and request quotas | https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/ **[verify exact path]** and https://www.netlify.com/pricing/ | Nothing. |
| G6 | Blobs strong-consistency production behaviour under contention; Blobs limits (key/value size, store count) | https://docs.netlify.com/build/data-and-storage/netlify-blobs/ | Type comments only (02). Local server is non-atomic. |
| G7 | Rollback ("Publish deploy") and locked deploys; secret scanning behaviour and config (`SECRETS_SCAN_*`) | https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/ and https://docs.netlify.com/security/secure-access-to-sites/secrets-scanning/ **[verify exact paths]** | Not covered; CLI has `deploy --prod-if-unlocked` which implies deploy locking exists. |
| G8 | Header precedence when several `[[headers]]` rules set the same header; `_headers` vs toml precedence | https://docs.netlify.com/manage/routing/headers/ | Parser joins repeated names within one rule with `, `; cross-rule precedence unknown. |
| G9 | Scheduled functions: minimum interval, execution limit, Free-plan availability | https://docs.netlify.com/build/functions/scheduled-functions/ (short link https://ntl.fyi/sched-func) | `config.schedule` takes a cron string; README says "currently in beta". |
| G10 | Function logs retention / observability limits | https://docs.netlify.com/build/functions/logs/ **[verify exact path]** | Nothing. |
| G11 | `netlify dev` Blobs behaviour (local sandbox vs live store) | https://docs.netlify.com/build/data-and-storage/netlify-blobs/ | Not stated in readable sources. |
