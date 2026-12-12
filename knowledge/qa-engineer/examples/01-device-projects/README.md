# 01 Device projects (Desktop Chrome, iPhone 15, Pixel 7)

**Goal:** one config, one spec, three device projects, local page via `webServer`, `--trace off`.

**Files:** `playwright.config.ts` (projects, `webServer`, `baseURL`), `server.mjs` (node:http page), `viewport.spec.ts` (heading visible; mobile viewport < 500 px), `package.json` (deps).

**Why good** (docs/01, 02): runner options top-level, device options in `use`; `webServer` with `reuseExistingServer: !CI`; `trace: 'off'` default; web-first assertion on a role locator; no network beyond localhost.

**WebKit note:** the real iPhone project is `{ ...devices['iPhone 15'] }` (runs WebKit). WebKit is not installed in this sandbox, so the project here sets `browserName: 'chromium'`: it exercises viewport, user agent and touch only, **not** Safari engine behaviour. `launchOptions.executablePath` is read from `PW_CHROMIUM` (sandbox only; omit on a normal machine).

Verified: `cd examples/01-device-projects && npm i && PW_CHROMIUM=/opt/pw-browsers/chromium npx playwright test --trace off` (run in a scratch copy; Playwright 1.66.0) -> `3 passed (2.6s)`; viewports 1280x720 (desktop), 393x659 (iPhone 15 emulated), 412x839 (Pixel 7), `isMobile=true` on both phones.
