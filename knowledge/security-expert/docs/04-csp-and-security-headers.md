Source: https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html
Read from: https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/Content_Security_Policy_Cheat_Sheet.md
Source: https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html
Read from: https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/HTTP_Headers_Cheat_Sheet.md
Read on: 2026-12-12

# CSP and security headers

Applies to `netlify.toml` `[[headers]]` (skill `web-security-headers`) and every Function response.

## Answer first: recommended header set
```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin      (or same-origin, our current choice; both fine)
Permissions-Policy: camera=(self), geolocation=(), microphone=()
Strict-Transport-Security: max-age=63072000; includeSubDomains   (no preload until reviewed) [verify Netlify already sends HSTS]
Cross-Origin-Opener-Policy: same-origin
```
Function responses with private data: `Cache-Control: no-store`. `sw.js`: `Cache-Control: no-cache`.
Differences from the current skill baseline: **add `object-src 'none'`** (both strict sample policies in the CS include it), add HSTS and COOP, add `microphone=()`.

## CSP (OWASP CSP CS)
- Deliver as an **HTTP header**, on **all** responses, not only `index.html`. A `<meta http-equiv>` CSP cannot carry `frame-ancestors`, `sandbox` or reporting, so a meta tag can't replace the header. Treat any new `<meta http-equiv="Content-Security-Policy">` in a proposal as a red flag (example 02 flags it).
- `default-src` is the fallback only for fetch directives that are not set. `frame-ancestors` **does not** fall back to `default-src`; set it explicitly. `frame-ancestors` makes `X-Frame-Options` obsolete.
- `'self'` allowlists are the "basic non-strict" policy. The CS prefers a **Strict CSP** (nonces or hashes + `'strict-dynamic'`) because allowlists are easier to bypass. For a static Netlify site with no inline scripts and only first-party JS, `script-src 'self'` is acceptable **provided nothing on our origin serves attacker-controlled JS**. That is exactly what Console Approve could create: an agent commit to `public/**` or `src/**` *is* same-origin script. So CSP does not protect against a malicious approved change; the path allow-list, red-flag scan and human review do.
- Never `'unsafe-inline'` / `'unsafe-eval'`. Don't use `X-Content-Security-Policy` / `X-WebKit-CSP`.
- Roll out changes with `Content-Security-Policy-Report-Only` first if unsure; both headers can coexist. `report-to` (with `Reporting-Endpoints`) is current; `report-uri` deprecated but still the fallback. A report endpoint would be another Function and costs invocations on the Free plan.
- `worker-src` is not set, so it falls back to `script-src` → `'self'`. Good: a service worker can only come from our origin.

## Other headers (OWASP HTTP Headers CS)
| Header | CS recommendation | Note for us |
|--------|------------------|-------------|
| `X-Content-Type-Options` | `nosniff` | set; also set correct `Content-Type` everywhere (`application/manifest+json` for the manifest) |
| `X-Frame-Options` | `DENY` if CSP `frame-ancestors` not possible | covered by `frame-ancestors 'none'` |
| `X-XSS-Protection` | don't set, or `0` | don't set |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | `same-origin` is stricter; fine |
| `Cache-Control` | `no-store` for sensitive; `no-cache` still allows storage | `/api/auth|agents|jobs|proposals|audit` → `no-store` |
| HSTS | `max-age=63072000; includeSubDomains; preload` | preload is hard to undo; only for a custom domain after review |
| COOP | `same-origin` | harmless for this app |
| COEP | `require-corp` | skip unless cross-origin isolation needed (it can break images/fonts) |
| CORP | `same-site` | optional |
| `Permissions-Policy` | disable all unneeded features | camera may be needed for label photos |
| `Access-Control-Allow-Origin` | specific origin, never `*` with credentials | **don't send any CORS headers** |
| `Server`, `X-Powered-By` | remove / generic | platform controlled |
| `Expect-CT`, HPKP | don't use | n/a |

## Tests
Every route (static page, `/sw.js`, `/manifest.webmanifest`, each `/api/*` incl. 401/403/429/500 responses) carries CSP + nosniff. Function error responses must also carry them: Netlify `[[headers]]` may not apply to Function responses **[verify]**, so set them in the shared response helper as well.

## Project-specific risk found while reading
Netlify reads `_headers` and `_redirects` files from the publish directory **[verify: docs.netlify.com unreachable]**. If `public/` is copied to the publish dir, an approved agent change to `public/_headers` could override or weaken the CSP, and `public/_redirects` could add a proxy rewrite (e.g. `/api/*` to a foreign host). Both should be on the deny-list (example 02 adds them).
