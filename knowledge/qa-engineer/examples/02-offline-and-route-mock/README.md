# 02 Offline and route mocking of an /api call

**Goal:** test an API-backed screen with no real upstream: mocked success, offline fallback, upstream 503 mapped to "token expired" (the DataWeb case from skill `test-automation`).

**Files:** `server.mjs` (serves the page; `/api/*` deliberately returns 500 "real API must not be called"), `offline.spec.ts`, `playwright.config.ts` (Pixel 7, `serviceWorkers: 'block'`), `package.json`.

**Why good** (docs/02, 03): `page.route(...).fulfill({ json })` with a fixture; `context.setOffline()`; guard test proves nothing reaches the "real" endpoint; roles (`status`, `listitem`) rather than CSS; `serviceWorkers: 'block'` so app logic is tested without SW interference.

**Lesson recorded:** the first run of the offline test FAILED because the `fulfill` route still answered while offline. Mocks mask offline mode; the fix is `page.unroute()` before `setOffline(true)` (left in the spec, commented).

Verified: first run `1 failed, 2 passed` (the masking bug above); after the fix `cd examples/02-offline-and-route-mock && PW_CHROMIUM=/opt/pw-browsers/chromium npx playwright test --trace off` -> `3 passed (1.5s)`.
