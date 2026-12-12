Source: https://playwright.dev/docs/test-configuration , https://playwright.dev/docs/test-projects , https://playwright.dev/docs/test-webserver , https://playwright.dev/docs/writing-tests
Read from: https://raw.githubusercontent.com/microsoft/playwright/main/docs/src/test-configuration-js.md , test-projects-js.md , test-webserver-js.md , writing-tests-js.md
Read on: 2026-12-12

# Playwright config, projects, webServer

## What to take
- Runner options are **top-level** in `playwright.config.ts`; browser/context options go in `use`. Do not mix them.
- Defaults worth knowing: 30 s per test, 5 s per `expect` (web-first assertions), `testMatch` = `**/*.@(spec|test).?(c|m)[jt]s?(x)`.
- CI-safe base (from the docs): `forbidOnly: !!process.env.CI`, `retries: process.env.CI ? 2 : 0`, `workers: process.env.CI ? 1 : undefined`, `globalTimeout`, `reporter`.
- `use.baseURL` lets tests call `page.goto('/')`; it also applies to `page.route` and `waitForURL`.

## Projects = device matrix
A project is a named group of tests with one configuration. The docs' device list uses `devices['Desktop Chrome']`, `devices['iPhone 12']` (project named "Mobile Safari"), `devices['Pixel 5']`. Run all, or one: `npx playwright test --project=<name>`.
For this app (see skill `e2e-device-testing`): Desktop Chrome, `iPhone 15` (WebKit), `Pixel 7`.
- **Check device names exist** in the installed version's registry (`deviceDescriptorsSource.json`); the docs examples name iPhone 12/13 and Pixel 5. In the sandbox, Playwright 1.66.0 accepted `iPhone 15` and `Pixel 7` (see example 01).
- Also useful: **split by file** (a `Smoke` project with `testMatch: /.*smoke.spec.ts/`, retries 0) for the post-Approve production smoke test ([ADR-001](../../../docs/decisions.md)).
- **Dependencies**: a `setup` project (e.g. login once) listed in `dependencies: ['setup']`; if setup fails the dependents do not run; `--no-deps` skips them.
- Override order matters: put your own `isMobile` etc. **after** `...devices[...]`.

## webServer
`webServer: { command, url, reuseExistingServer: !process.env.CI, timeout }` starts the app before tests. `url` must answer 2xx/3xx/400-403 to count as ready. Default start timeout 60 s. Array form for several servers (front end plus a mock backend). For this repo the CI target is `netlify dev` (skill `test-automation`); a mock upstream server should be a second `webServer` entry, never a real API.

## Test shape (writing-tests)
Tests perform actions then assert; Playwright auto-waits for actionability. Use web-first assertions (`await expect(locator).toBeVisible()`). Each test gets a fresh browser context (own storage and cookies), so tests are isolated.

## Trace modes (test-use-options, trace-viewer)
`trace`: `off`, `on`, `retain-on-failure`, `on-first-retry`, `on-all-retries` (plus `retain-on-first-failure`, `retain-on-failure-and-retries`). `on` is "performance heavy". Local: `npx playwright test --trace on` then `npx playwright show-report`. Team rule: **`--trace off` by default, `on-first-retry` on CI, turn on for a failing test**.
