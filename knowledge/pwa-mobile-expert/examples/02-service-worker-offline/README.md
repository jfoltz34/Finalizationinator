# Example 02: service worker with versioned precache, network-first data and a never-cache list

**Goal:** show the project's service-worker rules working in real Chromium, including offline (`context.setOffline(true)`) and the update flow.

**Files**
- `public/sw.js`: `shell-<VERSION>` precache in `install`; old caches deleted + `clients.claim()` in `activate`; `skipWaiting` only on a page message; `fetch`: non-GET ignored, `/api/(auth|agents|jobs|proposals)` **not intercepted at all**, `/api/(ecfr|fda|hts)` network-first with cache fallback (skips `no-store`, stamps `x-sw-cached-at`, marks `x-sw-from-cache`), everything else shell-first with navigation fallback to `/index.html`.
- `public/app.js`: registration plus update banner logic (`updatefound` -> `installed` + existing controller -> banner -> `postMessage('skipWaiting')` -> `controllerchange`).
- `server.mjs`: local mock only (static + fake `/api/*`; stamps `VERSION` into `sw.js`; `/api/ecfr/nostore` replies `Cache-Control: no-store`). No real upstream calls.
- `test.mjs`: the assertions.

**Why it is good** (docs/03-05): precache is atomic (`addAll` in `waitUntil`), stateless worker, private routes bypass the worker entirely so there is no code path that could cache them, the cache fallback is labelled for the UI ("offline, data from {date}"), and the update waits for a user decision.

**Not production code:** `sw.js` is deny-listed for the Console; a real one injects a build hash for `VERSION` and the real precache list, and needs security-expert review.

**Run:** `node test.mjs`

Verified: `cd knowledge/pwa-mobile-expert/examples/02-service-worker-offline && node test.mjs` printed steps 1, 2, 3a, 3b, 3c, 4 and `ALL OK`. Asserted: shell and data caches contain only `/`, `/index.html`, `/app.js` and `/api/ecfr/title-21`; offline the ecfr response comes back with the cache marker; offline auth, agents, jobs, proposals, no-store and an uncached hts path all fail; offline reload renders the cached shell; after the update is accepted only `shell-v2` remains. Gotcha found while writing it: `page.waitForFunction` did not reliably await an async predicate, so the test polls instead.
