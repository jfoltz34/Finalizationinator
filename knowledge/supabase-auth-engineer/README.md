# Knowledge: supabase-auth-engineer (Sloane)

Reference notes taken from the official Supabase documentation (and, where the docs are silent, the open-source Auth server and the installed supabase-js), plus worked examples that were run. Read all of it before answering; prefer it over memory. The design and owner runbook built on it is [docs/11-supabase-auth.md](../../docs/11-supabase-auth.md).

## Docs
| File | Summary | Main sources |
|------|---------|--------------|
| [01-auth-overview-and-api-keys.md](docs/01-auth-overview-and-api-keys.md) | Authn vs authz, publishable vs secret keys, how keys map to `anon`/`authenticated`, grants before RLS | Auth overview; API keys guide |
| [02-passwords-confirmation-reset.md](docs/02-passwords-confirmation-reset.md) | Sign-up with confirmation, no enumeration, what the email link does under PKCE, reset, password strength, identity linking | Passwords; Password security; General configuration; signUp reference; Identity linking; Auth `verify.go` |
| [03-redirect-urls.md](docs/03-redirect-urls.md) | Site URL fallback, allow-list globs with query strings, same-origin and loopback rules, our exact list | Redirect URLs guide; Auth `IsRedirectURLValid` |
| [04-pkce-and-supabase-js.md](docs/04-pkce-and-supabase-js.md) | PKCE 5 min/single use/same browser, `detectSessionInUrl` default and double exchange, storage key, every call's HTTP shape | PKCE flow guide; auth-js 2.120.0 source; JS reference |
| [05-jwts-signing-keys-jwks.md](docs/05-jwts-signing-keys-jwks.md) | JWKS endpoint and caching, HS256 refused (D16: ES256 required for go-live), ES256/RS256, key migration and rotation, claims (`aal` always present), jose options | JWT guide; Signing keys; JWT Claims Reference; jose 6.3.1 |
| [06-google-sign-in.md](docs/06-google-sign-in.md) | Google Cloud client setup, scopes, JS origins, the Supabase callback URI, why no One Tap | Sign in with Google guide |
| [07-rls-profiles-and-signup-trigger.md](docs/07-rls-profiles-and-signup-trigger.md) | RLS, `(select auth.uid())`, revoke-then-grant, security-definer trigger in a private schema, metadata never for authz, TRUNCATE finding | RLS guide; Managing user data |
| [08-sessions-and-sign-out.md](docs/08-sessions-and-sign-out.md) | **Q1 answered:** `/auth/v1/user` rejects signed-out tokens (`session_not_found`, HTTP 403); JWKS doesn't; sign-out scopes; token lifetime | Sessions; Signing out; Auth error codes; Auth `auth.go` |
| [09-mfa-totp-aal-amr.md](docs/09-mfa-totp-aal-amr.md) | **Q2 answered:** a re-verify refreshes the `totp` `amr` timestamp in the same session; **Q3 answered:** QR is raw SVG made a `data:` URL by supabase-js; AAL rules | MFA; MFA TOTP; auth-js 2.120.0; Auth `mfa.go`, `amr.go`, `sessions.go` |
| [10-rate-limits-smtp-captcha.md](docs/10-rate-limits-smtp-captcha.md) | Built-in email 2/h and team-only, custom SMTP, rate-limit table with defaults, `/user` limit question, CAPTCHA vs CSP | Rate limits (+ partial, shared config); Custom SMTP; CAPTCHA; Auth `api.go` |

## Examples (all run, Node 22.23.5)
| Example | What it shows | Result |
|---------|---------------|--------|
| [01-profiles-rls-pglite](examples/01-profiles-rls-pglite/) | `profiles` migration under Supabase-like grants: RLS, revokes, trigger, owner promotion, cascade | 18/18 pass |
| [02-jwks-verify](examples/02-jwks-verify/) | `requireUser` rules with jose: JWKS, getUser, auto, HS256 refused (D16), step-up `amr` check | 27/27 pass |
| [03-supabase-js-pkce-mock](examples/03-supabase-js-pkce-mock/) | supabase-js 2.120.0 flows against a mock: Google PKCE, sign-up, reset, MFA enrol/verify/re-verify, sign-out | 14/14 pass |

Each example has `package.json` + `package-lock.json` (no `node_modules`); run with `npm ci && node --test` in a copy outside the repo. Only dummy values are used (`sb_publishable_TEST_ONLY`, keys generated at test time).

## Answers to routed questions (2026-12-12)
| From | Question | Answer | Where |
|---|---|---|---|
| Quinn (A3) | Does `GET /auth/v1/user` reject the access token of a signed-out session? | **Yes**: 403 `session_not_found` (official error reference: "This can occur if the user has signed out"). JWKS-only checks and PostgREST still accept it until `exp`. | docs/08 |
| Quinn (A3) | Does a TOTP re-verify in an aal2 session add a fresh `amr` entry? | **Yes, by updating it**: one `totp` row per session, its timestamp set to now, new token for the same `session_id`. From server source; docs silent → live check **[verify]** | docs/09, examples 02/03 |
| Quinn (A3) | TOTP QR format? | Server: raw SVG. supabase-js 2.120.0 returns `data:image/svg+xml;utf-8,<svg…>`. `img-src 'self' data:` suffices. | docs/09 |
| Quinn (A3) | supabase-js storage key? | `sb-<first label of Supabase host>-auth-token` (production `sb-hifazyjrnbhkchlrzyqq-auth-token`) | docs/04 |
| Arden (A2) | Do access tokens always carry `aal`? | **Yes**: listed under "Required claims… always present". Keep "absent = aal1" as a defensive default (MFA guide). | docs/05 |
| Arden (A2) | Supabase URLs in docs/README.md | All confirmed via the docs search index except two: Google moved to `/auth/social-sign-in/auth-google` (old path redirects permanently); API keys canonical is `/getting-started/api-keys` (old path redirect **[verify]**); `/reference/javascript/auth-api` not seen in the index **[verify]**. | docs/11 §11 |
| Ada (A1) | `detectSessionInUrl` default with PKCE | `true`; it auto-exchanges `?code=` at init, so the page must not exchange again, or must set it `false`. | docs/04 |

## Gaps
- supabase.com is not reachable from this environment; guides were read from the docs' GitHub source and the docs search MCP. The Auth server behaviour in notes 03, 08 and 09 comes from `supabase/auth` at commit 3272cc4d; hosted Supabase may run a different release **[verify on the live project]**.
- Not read: Auth hooks, SSO, phone MFA, WebAuthn, the pricing page (Free-plan pausing, which session controls are paid: D2 **[verify]**).
