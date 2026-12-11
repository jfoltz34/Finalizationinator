---
name: e2e-device-testing
description: Run Playwright end-to-end tests with iPhone and Pixel emulation, offline and install checks, plus real-device testing. Use when testing user flows, PWA behaviour or releases.
---
# End-to-end and device testing

- Playwright projects: Desktop Chrome, `devices['iPhone 15']` (WebKit), `devices['Pixel 7']`. Run with `--trace off` (turn on for a failing test).
- Flows: login → agent list → streamed chat → task step loop → proposal → approve (against a **sandbox repo**); document pack build and export; regulation lookup.
- PWA checks: manifest fetch + required fields, SW registered and controlling, offline mode (`context.setOffline(true)`) shows cached data and the offline banner, update banner after a new SW.
- Real devices each release: Android Chrome install via `beforeinstallprompt`; iOS Safari Add to Home Screen, standalone launch, safe areas, keyboard behaviour.
- Lighthouse 12+ has no PWA category, so check installability with the manual checklist in [03](../../../docs/03-pwa-installability.md).
