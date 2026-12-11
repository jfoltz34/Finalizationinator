---
name: service-worker-offline
description: 'Build the service worker: precache, runtime caching, offline behaviour and the update flow. Use when editing sw.js, caching rules or offline UI.'
---
# Service worker and offline

- Register `/sw.js` at scope `/`. Versioned cache names; delete old caches in `activate`.
- **Precache** the app shell (HTML, CSS, JS, icons, manifest).
- **Network-first with cache fallback** for GET `/api/ecfr|fda|hts/*`; show "offline, data from {date}".
- **Never cache** `/api/auth/*`, `/api/agents/*`, `/api/jobs/*`, `/api/proposals/*`, or any response with `Cache-Control: no-store`.
- Update flow: new worker `installed` → banner "Update available, reload" → `postMessage('skipWaiting')` → `clients.claim()` → reload.
- Document packs created offline are drafts; re-validate online before export.
- `public/sw.js` is on the agents' **deny-list** (a bad worker persists on devices). Changes are human-reviewed only.
