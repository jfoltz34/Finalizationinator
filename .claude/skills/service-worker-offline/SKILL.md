---
name: service-worker-offline
description: 'Build the service worker: precache, runtime caching, offline behaviour and the update flow. Use when editing sw.js, caching rules or offline UI.'
---
# Service worker and offline

- Register `/sw.js` at scope `/`. Versioned cache names; delete old caches in `activate`.
- **Precache** the app shell (HTML, CSS, JS, icons, manifest).
- **Shells** (`/`, `/auth/`, `/agents/`, `/how-it-works/`, `/resources/`, `/guide/`): network-first with cache fallback. `/assets/*`, `/icons/*`, manifest: cache-first.
- **Never cache or intercept** (no `respondWith`, straight to the network): `/api/**`, cross-origin requests (Supabase, Google), any request with an `Authorization` header, non-GET and Range requests, and `/auth/` URLs carrying a `code`, `token_hash` or any query other than `?mode=signin|signup|forgot`. Never store non-200, redirected or `no-store`/`private` responses. (`/api/auth/*` no longer exists.)
- **Precache is tolerant:** a missing shell page is skipped with a console warning; install fails only if `/` fails.
- **Registration:** CSP has `require-trusted-types-for 'script'`, so register through a Trusted Types policy named `sw` whose `createScriptURL` allows only `/sw.js` (plain string if Trusted Types is absent). See `src/pwa/register.js`.
- Update flow: new worker `installed` → banner "Update available, reload" → `postMessage('skipWaiting')` → `clients.claim()` → reload.
- Document packs created offline are drafts; re-validate online before export.
- `public/sw.js` is on the agents' **deny-list** (a bad worker persists on devices). Changes are human-reviewed only.
