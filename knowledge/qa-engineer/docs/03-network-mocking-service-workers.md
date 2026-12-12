Source: https://playwright.dev/docs/network , https://playwright.dev/docs/mock
Read from: https://raw.githubusercontent.com/microsoft/playwright/main/docs/src/network.md , mock.md
Read on: 2026-12-12

# Network mocking and service workers

- **Mock an API completely** (no request leaves the browser): `await page.route('**/api/limits', route => route.fulfill({ json }))` before `page.goto`. `status`, `body`, `headers` also accepted (503 test in example 02).
- **Patch a real response**: `const response = await route.fetch(); await route.fulfill({ response, json: {...} })`. Not for CI here: it hits the upstream. Only against a local mock server.
- `context.route` applies to every page in the context; `page.route` to one page. Block assets with `route.abort()`. Register routes before navigation. Remove with `page.unroute`.
- **Glob patterns**: `*` matches anything except `/`, `**` includes `/`, `?` matches only a literal `?`, `{a,b}` lists options; the pattern must match the **entire** URL (so a query string needs `**` or a RegExp).
- **HAR replay** (`routeFromHAR`) exists for recorded multi-request fixtures; maps to our `tests/fixtures/<api>/` contract-fixture idea. Re-record on upstream drift (\`page.routeFromHAR('./hars/x.har')\`, per the mock page).
- **Service worker interplay (important for `public/sw.js`)**: if network events seem missing under `page.route`, the page's service worker is handling requests. Set `serviceWorkers: 'block'` in `use` to test app logic with mocks. Default is `'allow'`, which you need for SW/offline-cache tests.
  - Policy: two project groups. **App-logic specs** run with `serviceWorkers: 'block'`. **PWA specs** (SW registered and controlling, offline shell, update banner) run with `'allow'` and use a local mock backend instead of `page.route` for upstream data.
- The dedicated service-workers guide (routing requests *made by* a SW) is linked from the network page but I could not read it (see README Gaps).
- Rule from best-practices: do not test third-party servers; mock them. Never call real Claude or GitHub in CI.
