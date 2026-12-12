# 02 History-API back stack demo

Goal: show that system back closes an open sheet first, then leaves the screen, then leaves the app, with UI controls sharing the same path.

Files: `index.html`, `app.js` (state in `history.state`, `pushState` per level, `popstate` renders), `test.js` (Playwright, uses `page.goBack()`), `package.json`.

Why it is good (docs/03): one entry per level; scrim, Done and Up all call `history.back()`; start entry via `replaceState`; focus restored to the opener; test clicks first because `popstate` may not fire without interaction; 48 px targets.

Verified: `cd <scratch>/demo2 && node test.js` printed `OK: back closes sheet first, then screen, then leaves app` (Chromium via Playwright, 2026-12-12). Needs `playwright` resolvable (`npm i playwright` or global).
