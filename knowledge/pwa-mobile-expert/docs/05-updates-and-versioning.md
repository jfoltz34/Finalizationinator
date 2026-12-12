# 05. Updating the service worker, caches and installed-app metadata

Source: https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers#updating_your_service_worker ; https://web.dev/learn/pwa/update
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/service_worker_api/using_service_workers/index.md ; https://raw.githubusercontent.com/GoogleChrome/web.dev/main/src/site/content/en/learn/pwa/update/index.md ; manifest `id` page: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/progressive_web_apps/manifest/reference/id/index.md
Read on: 2026-12-12

## How an update is detected
The browser re-fetches `sw.js` and compares it **byte for byte** with the stored copy (web.dev). Any change, even a version constant, produces a new worker that installs in the background and then **waits**. Assets that are not in the worker file (our hashed JS/CSS) do not trigger an update by themselves: change something in `sw.js` per release, e.g. a build-time injected `VERSION` or precache manifest hash. A precache list that is embedded in the file does this automatically.

## Versioned caches (MDN)
- New worker opens a **new** cache name in `install` (`shell-<hash>`) so the old worker keeps serving from the old one.
- In `activate` delete every cache not on the keep list. MDN: promises in `waitUntil()` block other events, so cleanup finishes before the first fetch event.
- web.dev: installing a new version does not remove old caches by itself.

## Our update flow (matches project skill)
1. Page: `registration.addEventListener('updatefound', ...)`; on `installing.state === 'installed'` **and** `navigator.serviceWorker.controller` exists, show "Update available. Reload".
2. User taps: `worker.postMessage('skipWaiting')`; worker calls `self.skipWaiting()`; `activate` runs `clients.claim()`.
3. Page: on `controllerchange` reload once (guard against loops).
4. First install has no `controller`, so no banner: only show it for updates.
The example test drives this end to end, including "v1 caches still present while v2 waits" and "only v2 caches after accept".

## Never silently skip waiting when
- an Agent Console job or a proposal diff is on screen: the new worker may serve new JS to a page running old code (web.dev caution). Banner first, user decides, and persist nothing important in memory (jobs are resumed from the server on `visibilitychange`).

## Live updates vs next-load
web.dev: simplest model is "closed app" update (new assets used on next load). Live replacement is "complex". We use next-load plus banner.

## Manifest and installed-app metadata
- The manifest `id` is the identity; same `id` = update to the installed app, new `id` = a new app (MDN). Never change it casually.
- Name/icon/start_url updates reach WebAPK installs on Android (web.dev: WebAPKs "can update the icon and app's metadata"); **shortcuts cannot** update their icon or metadata. Plan for stale icons on some devices. How quickly Chrome applies manifest updates: **[verify]**, not covered in the pages read (web.dev links "manifest-update").

## Removing a worker
Deleting or renaming the file leaves the old registration on devices. Use `getRegistrations()` + `unregister()` from a page, or ship a replacement worker at the same URL that unregisters itself (web.dev update chapter mentions the API; the self-unregistering worker is our proposal **[verify in a test]**).

Example: ../examples/02-service-worker-offline/ (test step 4)
