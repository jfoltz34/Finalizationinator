# 04. Caching strategies and offline behaviour

Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching ; https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation
Also: https://web.dev/learn/pwa/serving (headings and strategy names only were read)
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/progressive_web_apps/guides/caching/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/progressive_web_apps/guides/offline_and_background_operation/index.md ; https://raw.githubusercontent.com/GoogleChrome/web.dev/main/src/site/content/en/learn/pwa/serving/index.md
Read on: 2026-12-12

## Answer first
Use **different strategies per resource class** (MDN: "a PWA will typically adopt different strategies for different resources"). For us:

| Resource | Strategy | Why |
|---|---|---|
| App shell: HTML, JS, CSS, icons, manifest | **Precache in `install`**, cache-first | needs to render with no network; fixed per version |
| `GET /api/ecfr|fda|hts/*` (public regulatory data) | **Network-first**, cache fallback | freshness matters, stale beats nothing; UI says "offline, data from {date}" |
| `/api/auth|agents|jobs|proposals/*` | **Network only; do not intercept** | private, stateful, must never be served stale (project rule) |
| Any response with `Cache-Control: no-store` | never put in cache | explicit server intent |
| Non-GET requests | never cached | MDN: caching a POST is never appropriate |

## Strategies, per MDN
- **Cache first** (precached resources only): look in cache, else network and store. MDN keeps a network fallback even for precached files because "the cache can be cleared, either by the browser or by the user".
- **Cache first with refresh** (stale-while-revalidate): answer from cache, always refetch to update. MDN's sample excludes `.json`. Good for icons or fonts, **wrong for API data we must not show stale without a label**.
- **Network first**: try the network, on success update cache, on failure use cache. MDN: right where freshness matters but a cached copy beats nothing.
- Network-only is correct when out-of-date data is worse than none (MDN's example: a product list). For compliance output (document packs, approvals) treat as network-only or draft-labelled.

## Implementation rules from the docs
- `response.clone()` before caching; bodies are read once.
- Only cache `response.ok` results (MDN samples check this).
- If caching runs after `respondWith`, wrap it in `event.waitUntil()` so the worker is not killed mid-write (Using Service Workers).
- Always return a `Response` (fall back to `Response.error()` or a 408 text response) or navigation gets a browser error page.
- Navigation preload (`registration.navigationPreload.enable()` in `activate`, use `event.preloadResponse`) removes worker startup latency for navigations; optional, only worth it if shell fetches ever go to the network.
- Offline navigations to non-precached routes: serve `/index.html` for `request.mode === 'navigate'` so the SPA can render its offline state (this is our pattern; MDN shows a similar fallback page).

## What offline means for QA data
- Cached regulatory data is a reference only: show date; the **human QA lead signs off** requirements, and stale data must never be silently exported.
- Document packs made offline are drafts and must be revalidated online before export (project rule).
- `Cache` stores pairs keyed by request, so `caches.match(req, { ignoreSearch: true })` is how the example matches `/?source=pwa` to the cached `/`.

## Example
../examples/02-service-worker-offline/ runs in Chromium: data API served from cache offline with an `x-sw-from-cache` marker; auth/agents/jobs/proposals and `no-store` responses are absent from every cache and fail offline.
