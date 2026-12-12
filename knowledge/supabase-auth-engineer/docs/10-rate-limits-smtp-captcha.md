Source: https://supabase.com/docs/guides/auth/rate-limits
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/rate-limits.mdx and `apps/docs/content/_partials/auth_rate_limits.mdx`; values from `packages/shared-data/config.ts` (repo commit 6cf74b7e)
Source: https://supabase.com/docs/guides/auth/auth-smtp
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/auth-smtp.mdx
Source: https://supabase.com/docs/guides/auth/auth-captcha
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/auth-captcha.mdx
Source: Auth server `internal/api/api.go` (route limiters), https://github.com/supabase/auth (commit 3272cc4d)
Read on: 2026-12-12

# Rate limits, custom SMTP, CAPTCHA

Applies to: D2, D5, docs/07 SEC-AUTH-13, owner checklist docs/11 §7.

## Answer first
1. **Built-in email: 2 emails per hour, on every plan**, and it **only delivers to members of the project's organization team** ("Email address not authorized" for anyone else). It's "not meant for production use". **Custom SMTP is mandatory before any real user** signs up or resets a password.
2. With custom SMTP set in the dashboard the email limit becomes **30/hour** (adjustable). Providers named: Resend, AWS SES, Postmark (and others). Set up **SPF, DKIM, DMARC** on the sending domain. Don't put user-supplied data (names) in auth emails.
3. CAPTCHA (hCaptcha or Cloudflare Turnstile) needs the provider's script in the page, which our CSP forbids (D5: off at launch).

## Auth rate limits (defaults from `shared-data/config.ts`)
| Operation | Path | Limited by | Default |
|---|---|---|---|
| Emails sent | all email-sending endpoints | project | **2/h built-in**; configurable with custom SMTP |
| Sign-ups and sign-ins | `/signup`, `/recover`, `/resend`, `/magiclink`, `/otp`, `/user` | IP | 30 per 5 min, burst 30 |
| Signup confirmation | `/signup` | user | one per 60 s |
| Password reset | `/recover` | user | one per 60 s |
| Verification | `/verify` | IP | 30 per 5 min, burst 30 |
| Token (password, refresh, PKCE) | `/token` | IP | 150 per 5 min, burst 30 |
| MFA challenge / verify | `/factors/:id/challenge`, `/verify` | IP | **15/min, burst 30**, not configurable |

- Token bucket; most buckets hold 30, so an idle client can burst 30.
- IP forwarding (`Sb-Forwarded-For`) needs a **secret key**, so it is not available to us (ADR-006).

## Why `/auth/v1/user` matters to our Functions
- Our Functions call `GET /auth/v1/user` from Netlify's shared egress IPs (getuser mode, and every Approve). The docs table lists `/user` under the per-IP sign-in limit (30 per 5 min). The server source (`api.go`) applies a limiter only to **`PUT /user`**, not to `GET /user`. If `GET` were limited per IP, every user behind the same Netlify IP would share 30 calls per 5 minutes. **[verify on the live project]**. Until then: prefer `auto`/`jwks` mode (asymmetric keys on), so getUser runs only at Approve; treat a 429 from Auth as `503 auth_unavailable`, never as "valid".

## Owner settings
- **Authentication → Emails → SMTP Settings**: host, port, user, password, sender email and name. The SMTP password lives only in the Supabase dashboard.
- **Authentication → Rate Limits**: leave defaults, or set the email limit to what the SMTP provider allows.
- **Attack Protection**: CAPTCHA off (D5); leaked-password protection is Pro-only (note 02).
