# Example 03: install button flow and iOS help card

**Goal:** the install UX logic, unit-tested without a DOM, then wired in a page and driven in Chromium.

**Files**
- `public/install.js`: `detectPlatform(nav)`, `isInstalled(win)` (`display-mode: standalone` or legacy `navigator.standalone`), `shouldShowIosHelp({win, storage})`, `createInstallController({win, ui, onOutcome})` (captures `beforeinstallprompt`, `preventDefault`, single-use `prompt()`, `appinstalled`).
- `public/index.html`, `public/main.js`: hidden button, hidden iOS card with dismiss stored in `localStorage`.
- `install.test.mjs`: `node:test` with fake `navigator`/`window` and fake events.
- `browser.test.mjs`: Chromium; dispatches a synthetic `beforeinstallprompt` (headless Chromium never fires the real one); second context with an iPhone user agent for the help card.

**Why it is good** (docs/02): button hidden until the browser says installable; event reused zero times; state cleared whether accepted or dismissed; `appinstalled` covers installs via browser UI; iOS gets help instead of a dead button; installed apps see neither.

**Open items [verify]:** the iPadOS "MacIntel + touch points" heuristic and `navigator.standalone` are not in the MDN/web.dev pages read (they come from project doc 03 and general practice); confirm on a real iPad/iPhone. The synthetic event only proves our wiring, not that Chrome would fire the real event: test that on a real Android device every release.

**Run:** `node --test install.test.mjs && node browser.test.mjs` (or `npm test`)

Verified: `cd knowledge/pwa-mobile-expert/examples/03-install-button-flow && node --test install.test.mjs` gave `# tests 4 / # pass 4 / # fail 0`; `node browser.test.mjs` printed `chromium: capture -> show -> prompt() once -> hide: ok`, `iPhone UA: help card shown, dismissible, stays dismissed: ok`, `ALL OK`.
