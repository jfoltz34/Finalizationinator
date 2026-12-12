---
name: web-security-headers
description: Set and review CSP and other security headers for the static site and functions. Use when editing netlify.toml headers, adding scripts, styles, fonts or third-party resources.
---
# Web security headers

Generated at build by `scripts/write-headers.mjs` into `dist/_headers` (one CSP only; none in `netlify.toml`). The Supabase origin comes from `VITE_SUPABASE_URL`. Exact text: [docs/07](../../../docs/07-agent-console-security.md) SEC-HDR-01/02.
```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' <SUPABASE_ORIGIN>; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; require-trusted-types-for 'script'
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
Cross-Origin-Opener-Policy: same-origin
Strict-Transport-Security: max-age=63072000; includeSubDomains
```
- No inline scripts or `eval`; no third-party script hosts. Self-host fonts and libraries.
- `connect-src` allows only our functions and the one Supabase project origin (auth calls from supabase-js). Google sign-in is a top-level navigation, so it needs no CSP entry.
- Access tokens live in `localStorage`: no inline script, no HTML sinks (Trusted Types throws on them), `textContent` only.
- `Referrer-Policy: same-origin` keeps the auth `?code=` out of cross-origin `Referer`.
- Every `/api/*` response: `Cache-Control: no-store`, `nosniff`, `Content-Type` (set in `_lib/http.mts`; `_headers` may not apply to functions **[verify]**).
- `sw.js`: `Cache-Control: no-cache` so updates are picked up.
- Loosening any directive needs security-expert sign-off and a reason in the commit.
