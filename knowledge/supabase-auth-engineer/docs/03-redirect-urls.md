Source: https://supabase.com/docs/guides/auth/redirect-urls
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/redirect-urls.mdx (repo commit 6cf74b7e)
Source: Auth server `internal/utilities/request.go` `IsRedirectURLValid`, https://github.com/supabase/auth (commit 3272cc4d)
Read on: 2026-12-12

# Site URL and redirect URLs

Applies to: owner checklist in docs/11 §7, docs/07 SEC-AUTH-11/12, D6, ABUSE-16/17.

## Answer first
1. The **Site URL** is the fallback redirect "when no allowed redirect URL applies… This setting is critical for email confirmations and password resets." Set it to the production URL (it starts as `http://localhost:3000`).
2. `redirectTo` / `emailRedirectTo` must match the **Redirect URLs** allow-list (Authentication → URL Configuration). If missing or not allowed, Auth falls back: "For a request from a browser, the fallback is the root URL of the site that sent it, if that URL is allowed. Otherwise, it's your Site URL."
3. Wildcards exist (`*`, `**`, `?`, …; separators are `.` and `/`). Supabase recommends "setting the **exact** redirect URL path for your site URL in production". The guide's Netlify recipe (`https://**--my_org.netlify.app/**`) is exactly what D6 rejects: no Deploy Preview patterns.
4. Errors come back in the redirect URL (`error`, `error_description`); show them with `textContent` only (SEC-AUTH-11).

## How the server really matches (source, `IsRedirectURLValid`)
| Rule | Effect for us |
|---|---|
| Same **scheme + host + port as the Site URL** → allowed, **no list entry needed** (port ignored for localhost) | Any path on the production origin is accepted. The exact production entries in docs/11 are kept for clarity and in case the Site URL changes, but the real control is "Site URL = production origin, and no other host on the list". |
| Decimal-IP hosts refused; **any loopback IP (`127.0.0.1`, `::1`) is always allowed** | Low risk with PKCE: a code sent to someone's own loopback can't be exchanged without the verifier in the browser that started the flow. Noted for security-expert. |
| Otherwise, each allow-list entry is a **glob** matched against the URL **with its query string** (fragment removed) | Our entries include `?mode=callback`. In a glob, `?` matches one non-separator character, and that includes a literal `?`, so `http://localhost:8888/auth/?mode=callback` matches itself. supabase-js and Auth append `&code=…` after our query, and that still matches **[verify on the live project]**: the glob has no trailing wildcard, and the match is done on the `redirect_to` we send, before the code is added. |
| Nothing matches → Site URL | A foreign `redirectTo` can't steal a code. Example 03 test "redirectTo outside the allow-list falls back to the Site URL". |

## Our list (docs/13 §1.2, D6)
- Site URL: `https://<production site>` (the Netlify production URL or custom domain).
- Redirect URLs (exact, no wildcards):
  - `https://<production site>/auth/?mode=callback`
  - `https://<production site>/auth/?mode=reset`
  - `http://localhost:8888/auth/?mode=callback`
  - `http://localhost:8888/auth/?mode=reset`
- docs/07 SEC-AUTH-12 writes the dev entry as `http://localhost:8888/**`; docs/13 writes exact entries. Exact is narrower and works; the difference is flagged to the orchestrator.

## Email templates
- If templates are customised with `{{ .SiteURL }}`, they ignore `redirectTo`; the guide says to use `{{ .RedirectTo }}` then. We keep the default `{{ .ConfirmationURL }}`, which already carries `redirect_to` (see note 02).
