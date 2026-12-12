# 03. Service worker lifecycle, scope and registration

Source: https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers ; https://developer.mozilla.org/en-US/docs/Web/API/Clients/claim ; https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/skipWaiting ; https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Service-Worker-Allowed
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/service_worker_api/using_service_workers/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/clients/claim/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/serviceworkerglobalscope/skipwaiting/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/http/reference/headers/service-worker-allowed/index.md
Read on: 2026-12-12

## Lifecycle in one table
| Phase | What happens | What we do |
|---|---|---|
| register | page calls `navigator.serviceWorker.register('/sw.js', { scope: '/' })` | feature-detect `'serviceWorker' in navigator`; browsers without it just run online |
| install | first event; fires once per new worker version | `event.waitUntil(caches.open(v).then(c => c.addAll(shell)))`; if the promise rejects, install **fails** and the worker does nothing, which is what we want |
| waiting | a replacement worker waits while the old one controls clients | show the update banner (doc 05) |
| activate | new worker takes over after old clients close, or after `skipWaiting()` | delete caches whose name is not on the keep list |
| controlling | a document is controlled only if it was loaded after activation | `clients.claim()` adopts already-open pages |

Key quote (MDN): "a document starts life with or without a service worker and maintains that for its lifetime", so the first visit is not controlled unless the worker calls `clients.claim()`. MDN also warns `claim()` makes the worker control pages that loaded over the network or via another worker.

## Scope and registration failures (MDN)
- Register with an origin-relative path (`/sw.js`), same origin as the app. Registration fails if not in a secure context, the path is wrong, the origin differs, or the requested `scope` is broader than the script path allows.
- Default scope = the directory of the script. **`/sw.js` at the site root gives scope `/`**, which is why `public/sw.js` stays at the root. `Service-Worker-Allowed` can broaden it, but MDN advises avoiding broad scopes unless necessary: not needed for us.
- Private browsing, blocked cookies and similar settings can also prevent registration: the app must work without the worker.
- A worker has no DOM and shares one instance across all pages in scope, so avoid mutable globals. Workers can be stopped when idle and restarted for events (offline guide), so never keep state only in memory.
- `localStorage` is not available in a worker (synchronous). IndexedDB and the Cache API are.

## Events
`install`, `activate`, `message`, and functional events `fetch`, `sync`, `push`. `fetch` fires for navigations and every subresource in scope, including cross-origin ones requested by an in-scope page. If the handler does not call `respondWith()`, the request goes to the network as if no worker existed (MDN Caching guide). **That is how we exclude `/api/auth|agents|jobs|proposals`: no `respondWith`, so the worker never sees the response.**

## skipWaiting and claim
- `self.skipWaiting()`: forces the waiting worker to become active; only matters if one is waiting; commonly called in `install`. Pair with `clients.claim()` for the update to reach all open pages immediately.
- `clients.claim()` in `activate` fires `controllerchange` on each newly controlled client.
- web.dev caution (Update chapter): `skipWaiting()` means pages loaded by the old worker may be served by the new one; "if this might prevent your app from working, don't use skipWaiting()". Our design therefore calls it only after the user accepts the banner, and the page reloads on `controllerchange`.

## Project implications
- `public/sw.js` is deny-listed for the Console; changes need a human-reviewed session plus security-expert review (a bad worker persists on devices).
- Serve `sw.js` with `Cache-Control: no-cache` (project skill; web.dev says the browser compares the bytes on each update check).
- Deleting or renaming `sw.js` does **not** remove an installed worker; web.dev: use `getRegistrations()` and `unregister()` to retire one. Plan a "kill switch" worker (same URL, unregisters itself) before ever moving the file.

Example: ../examples/02-service-worker-offline/
