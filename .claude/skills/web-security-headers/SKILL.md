---
name: web-security-headers
description: Set and review CSP and other security headers for the static site and functions. Use when editing netlify.toml headers, adding scripts, styles, fonts or third-party resources.
---
# Web security headers

Baseline in `netlify.toml`:
```
Content-Security-Policy: default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Permissions-Policy: camera=(self), geolocation=()
```
- No inline scripts or `eval`; no third-party script hosts. Self-host fonts and libraries.
- `connect-src 'self'` keeps all API calls behind our functions.
- Function responses with private data: `Cache-Control: no-store`.
- `sw.js`: `Cache-Control: no-cache` so updates are picked up.
- Loosening any directive needs security-expert sign-off and a reason in the commit.
