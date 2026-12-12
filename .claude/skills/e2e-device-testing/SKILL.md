---
name: e2e-device-testing
description: Run Playwright end-to-end tests with iPhone and Pixel emulation, offline and install checks, plus real-device testing. Use when testing user flows, PWA behaviour or releases.
---
# End-to-end and device testing

- Playwright projects: Desktop Chrome, `devices['iPhone 15']` (WebKit), `devices['Pixel 7']`. Run with `--trace off` (turn on for a failing test).
- Flows (against the mocks: Supabase 54321, Anthropic 54322, GitHub 54323; app on 8888; never the real repo or api.anthropic.com): sign up / sign in / reset / Google callback / MFA enrol + verify → agent list → streamed chat → task step loop → proposal → approve with step-up TOTP; `user` sees "not allowed"; sign-out clears `sessionStorage`; document pack build and export; regulation lookup.
- Auth checks: `code` gone from the URL after the callback; `next=//evil.example` lands on `/`; no auth request or `Authorization` request is served from the SW cache.
- PWA checks: manifest fetch + required fields, SW registered and controlling, offline mode (`context.setOffline(true)`) shows cached data and the offline banner, update banner after a new SW.
- Real devices each release: Android Chrome install via `beforeinstallprompt`; iOS Safari Add to Home Screen, standalone launch, safe areas, keyboard behaviour.
- Lighthouse 12+ has no PWA category, so check installability with the manual checklist in [03](../../../docs/03-pwa-installability.md).
