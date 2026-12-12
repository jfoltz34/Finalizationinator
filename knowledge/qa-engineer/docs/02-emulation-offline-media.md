Source: https://playwright.dev/docs/emulation , https://playwright.dev/docs/test-use-options
Read from: https://raw.githubusercontent.com/microsoft/playwright/main/docs/src/emulation.md , test-use-options-js.md
Read on: 2026-12-12

# Emulation: devices, offline, locale, media

- **Devices**: `devices['<name>']` sets userAgent, screen size, viewport, `deviceScaleFactor`, `isMobile`, `hasTouch` and default browser type. "isMobile" = the meta viewport tag is honoured and touch events are on. Override the viewport per test with `page.setViewportSize`.
- **Locale and timezone**: `use: { locale: 'de-DE', timezoneId: 'Europe/Berlin' }` globally or per test (`test.use`). Use for date and number format checks on EU/Asia label previews.
- **Colour scheme**: `colorScheme: 'light' | 'dark' | 'no-preference'`; `page.emulateMedia({ colorScheme })` to switch mid-test; `media: 'print'` to test print CSS (document packs).
- **Accessibility media** (needed for our glass fallbacks): `reducedMotion: 'reduce'`, `forcedColors: 'active'`, `contrast: 'more'`; all also in `page.emulateMedia({...})`. The page I read does **not** list `prefers-reduced-transparency`; test that one with a CSS-level check or real device **[verify]**.
- **Offline**: `use: { offline: true }` in config, or at runtime `context.setOffline(true|false)` (used and passing in example 02; the BrowserContext API page itself was not read, see README Gaps). Offline emulation affects HTTP page navigations, `fetch()`, XHR. WebSockets and WebRTC behave differently per browser, so do not use it to test those.
- **Gotcha found while testing (example 02):** a `page.route` that `fulfill`s answers before the network is touched, so it **masks offline mode**. Call `page.unroute(...)` (or `route.abort()`) before asserting offline behaviour.
- **WebKit availability**: iPhone descriptors default to WebKit. If WebKit is not installed (as in the sandbox) run the iPhone project on Chromium with `browserName: 'chromium'`; it checks layout/viewport/UA/touch but **not** Safari engine behaviour. Real-device iOS checks stay mandatory.
- Geolocation and permissions exist but are not needed by this app.
