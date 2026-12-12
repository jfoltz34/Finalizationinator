# knowledge/qa-engineer

Reference notes and runnable examples for the QA engineer role. Taken from official docs read on 2026-12-12.

## Docs
| File | Summary |
|------|---------|
| docs/01-config-projects-webserver.md | Config, device projects, webServer, trace modes, test shape |
| docs/02-emulation-offline-media.md | Device, locale, colour scheme, reduced motion/forced colours, offline, WebKit fallback, mock-masks-offline gotcha |
| docs/03-network-mocking-service-workers.md | `page.route`, fulfill, glob rules, HAR, `serviceWorkers: 'block'` policy |
| docs/04-accessibility-axe.md | AxeBuilder usage, tags, include/exclude, known issues, limits |
| docs/05-locators-best-practices.md | Locators, web-first assertions, isolation, traces |
| docs/06-vitest-unit-and-mocks.md | Vitest setup, `vi` mocks, MSW with `onUnhandledRequest: 'error'` |

## Examples (all run in sandbox, Playwright 1.66.0, @axe-core/playwright 4.14.1, Node 22)
| Folder | Summary |
|--------|---------|
| examples/01-device-projects | Desktop Chrome + iPhone 15 (Chromium-emulated, no WebKit here) + Pixel 7 against a local page |
| examples/02-offline-and-route-mock | Mocked /api, offline fallback, 503 mapping |
| examples/03-axe-accessibility | Failing page then fixed page under axe |

Run an example: copy its folder, `npm i`, then `PW_CHROMIUM=/opt/pw-browsers/chromium npx playwright test --trace off` (omit the variable where Playwright browsers are installed).

## Sources read (all 2026-12-12, via raw.githubusercontent.com)
- microsoft/playwright `docs/src/`: `writing-tests-js.md`, `test-configuration-js.md`, `test-projects-js.md`, `test-webserver-js.md`, `test-use-options-js.md`, `test-assertions-js.md` (intro only), `emulation.md`, `network.md`, `mock.md`, `accessibility-testing-js.md`, `trace-viewer.md`, `best-practices-js.md`, `locators.md` (headings and strictness section)
- dequelabs/axe-core-npm `packages/playwright/README.md` (develop branch)
- vitest-dev/vitest `docs/guide/index.md`, `guide/mocking.md`, `guide/mocking/requests.md` (first part)

## Gaps (facts stay **[verify]**)
- Playwright **service-workers guide** (`docs/src/service-workers.md`, 404 at that path) and `service-workers-experimental`: not read. Notes on SW routing rely only on `network.md` and the `serviceWorkers` option.
- Playwright API reference (`BrowserContext.setOffline`, `Browser.newContext` options): not read; `setOffline` is confirmed only by running example 02, and `offline: true` by `emulation.md`.
- Device registry (`deviceDescriptorsSource.json`): not read; `iPhone 15`/`Pixel 7` confirmed only by running them.
- `prefers-reduced-transparency` emulation: not in the pages read.
- axe-core rule/tag list (e.g. `wcag22aa`), axe behaviour on glass/`backdrop-filter` contrast: axe-core docs not read.
- Vitest config reference (`include`, `unstubEnvs`), `vi` API page, and a Vitest run: not read/executed.
- WebKit not installed in the sandbox: iPhone project validated only as Chromium emulation.
- Playwright `trace` files/Trace Viewer UI not exercised (traces kept off).
