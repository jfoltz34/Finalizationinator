Source: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
Read from: https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.md
Source: https://owasp.org/Top10/2025/A01_2025-Broken_Access_Control/ and https://owasp.org/Top10/2025/A10_2025-Mishandling_of_Exceptional_Conditions/
Read from: https://raw.githubusercontent.com/OWASP/Top10/master/2025/docs/en/A01_2025-Broken_Access_Control.md (and A10)
Source: `@netlify/blobs` 11.1.13 published type definitions (npm)
Read from: https://registry.npmjs.org/@netlify/blobs/-/blobs-11.1.13.tgz → `package/dist/main.d.ts`
Read on: 2026-12-12

# CSRF / Origin checks and rate limits

Worked code: [examples/03-csrf-ratelimit](../examples/03-csrf-ratelimit/).

## Answer first
Every state-changing `/api/*` call must pass, in order: `POST` → `Content-Type: application/json` → `Sec-Fetch-Site` is absent or `same-origin` → `Origin` present, not `null`, and **exactly** equal to the configured site origin (`process.env.URL`). Otherwise 403 with no detail. Then the rate limiter, then `requireSession`.

## Why each layer (CSRF CS)
- **SameSite=Strict is defence in depth, not the CSRF defence.** It is scoped to the registrable domain, not the origin; it does nothing about client-side CSRF; browser defaults vary. The CS lists when SameSite alone may suffice (no shared registrable domain with hosts you don't control, no state change on GET, Strict, plus Origin checks). On `*.netlify.app` we share a registrable domain with other Netlify sites **[verify whether netlify.app is on the Public Suffix List]**; until verified, treat `same-site` as untrusted.
- **Fetch Metadata**: `Sec-Fetch-Site` is the primary modern signal; reject non-safe methods when it is `cross-site`. Treat `same-site` as untrusted unless the threat model trusts siblings (ours doesn't: Deploy Previews and other sites are siblings). A fallback to Origin verification is "a mandatory requirement" because older clients omit the headers.
- **Disallow simple content types**: `<form>` posts (`application/x-www-form-urlencoded`, `multipart/form-data`, `text/plain`) are sent cross-origin without preflight. Requiring `application/json` forces a preflight for cross-origin callers, and we answer no CORS.
- **Origin check**: must be an exact match of the whole origin, so `https://site.example.evil.test` fails. `Origin: null` and a missing Origin are **not** evidence of same-origin: reject.
- **Target origin** must come from configuration, not `Host` / `X-Forwarded-Host` (client-controllable unless a trusted proxy overwrites them; see also Input Validation CS "Host and Forwarded Headers").
- **No state change on GET**, anywhere. Logout too is POST.
- **Login CSRF** is real: the login POST gets the same Origin + JSON checks.
- If any CORS header is ever added: exact-match allowlist, never `*` with credentials, never `null`, send `Vary: Origin`.

## Rate limits (A01, A07, A10 2025; LLM10)
- OWASP A01:2025: "Implement rate limits on API and controller access". A07:2025 flags apps that permit brute force. A10:2025: "Nothing in information technology should be limitless".
- Limits from the `rate-limiting-cost-control` skill: login 5/15 min per IP; chat 30/h; jobs 10/h and 3 concurrent; approvals 10/h. Return **429 + `Retry-After`**.
- **Implementation detail that matters:** a plain read-then-write counter races. 40 parallel requests can all read `count=3` and all succeed. `@netlify/blobs` v11 types expose conditional writes: `set/setJSON(key, value, { onlyIfNew: true })` and `{ onlyIfMatch: etag }`, returning `{ modified, etag }` ("If it doesn't match, or if a concurrent write to the same key wins the race, the operation will return with `modified: false`"). Use them as compare-and-swap, with `getStore({ name, consistency: 'strong' })`. Example 03 shows the naive version letting a flood through and the CAS version holding exactly at the limit.
- **Fail closed** for security limits: if the store errors or contention exhausts retries, deny (login, approve). For chat, failing closed is also fine on a single-team tool.
- **Per-IP subject**: use the platform-supplied client IP (Netlify Functions `context.ip`) **[verify]**; never the left-most `X-Forwarded-For` value a client can set.
- Key: `rl:<kind>:<subject>:<windowStart>`. Old windows can be left to expire or be swept; they never block new windows.
- Netlify declarative `rateLimit` config: plan availability **[verify]**; don't rely on it on the Free plan ([ADR-002](../../../docs/decisions.md)).

## Tests (security-testing skill + example 03)
Foreign Origin, suffix-trick Origin, `http://` downgrade, `Origin: null`, missing Origin, `Sec-Fetch-Site: cross-site` / `same-site`, `text/plain`, form-encoded, GET → all 403. 6th login → 429 with `Retry-After`. 40 concurrent approvals → exactly 10 allowed.
