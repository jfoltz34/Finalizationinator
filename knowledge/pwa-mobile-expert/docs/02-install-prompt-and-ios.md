# 02. Install prompt, beforeinstallprompt, display-mode and iOS

Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt ; https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event ; https://developer.mozilla.org/en-US/docs/Web/API/BeforeInstallPromptEvent ; https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/display-mode ; https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/progressive_web_apps/how_to/trigger_install_prompt/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/window/beforeinstallprompt_event/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/beforeinstallpromptevent/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/css/reference/at-rules/@media/display-mode/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/progressive_web_apps/guides/installing/index.md ; web.dev learn/pwa/installation and installation-prompt (https://raw.githubusercontent.com/GoogleChrome/web.dev/main/src/site/content/en/learn/pwa/installation/index.md, .../installation-prompt/index.md)
Read on: 2026-12-12

## Three ways to build in-app install UI (MDN, current)
| Mechanism | Status in MDN |
|---|---|
| `<install>` element | easiest, no JS; browser renders the button |
| `navigator.install()` | JS, custom UI |
| `beforeinstallprompt` event | "older ... should only be used as a fallback for non-supporting browsers" |

The two newer APIs are very new and MDN does not list support in the pages I read, so **[verify] support** before relying on them. The project plan (skill `pwa-manifest-install`) uses `beforeinstallprompt`, which is the right fallback; keep it and feature-detect `navigator.install` later.

## The beforeinstallprompt recipe (MDN)
1. Button starts `hidden` (not every browser can install).
2. On `beforeinstallprompt`: `event.preventDefault()` (suppresses the browser's own mini-infobar/dialog), keep the event, unhide the button.
3. On click: `const { outcome } = await event.prompt()`; outcome is `"accepted"` or `"dismissed"`.
4. **One use per event.** Clear the saved event and hide the button after `prompt()` regardless of outcome. web.dev: after a dismissal, wait until the browser fires the event again.
5. Listen to `appinstalled` (on `window`) to hide the button when the user installs through browser UI instead.

The event does not fire if the app is already installed, fails the criteria, or cannot be installed on the device (MDN). No guaranteed timing; "usually on page load". The interface is marked **non-standard / experimental** on MDN. The web.dev version reads `event.userChoice` for analytics, MDN's current version uses the return value of `prompt()`; both appear in the sources, so handle the `prompt()` result and do not depend on `userChoice`.

## Detecting installed mode
`@media (display-mode: standalone)` (CSS) or `window.matchMedia('(display-mode: standalone)').matches` (JS) reflect the mode **actually in use**, which can differ from the manifest request (MDN). Values: browser, fullscreen, minimal-ui, standalone, picture-in-picture, window-controls-overlay.

## Android specifics
- Chrome with Google Mobile Services and Samsung Internet on Samsung devices install a **WebAPK** (launcher icon, entry in Settings > Apps, can update icon and metadata). Others (Firefox, Edge, Opera, Brave, Chrome without GMS) add a browser-badged **shortcut** (web.dev, MDN).
- A PWA installed through one browser is separate from the same PWA installed through another: no shared data (MDN).

## iOS / iPadOS specifics
- **No install prompt and no `beforeinstallprompt`**: install is manual, via Share > Add to Home Screen (web.dev). Add `<link rel="apple-touch-icon" href="...">`; without it the icon is a screenshot of the page (web.dev).
- Only `standalone` display is supported; `minimal-ui` falls back to a browser shortcut and `fullscreen` to standalone (web.dev).
- Home-screen apps run in a separate process ("Web.app") from Safari; expect small differences, and each Home Screen install has **isolated storage** and counts as a separate app (web.dev).
- Which iOS browsers can install: **sources disagree**. MDN (current): iOS 16.4+ can install from the Share menu in Safari, Chrome, Edge, Firefox, Orion; 16.3 and earlier Safari only. web.dev (2022): only Safari. Treat MDN as the newer source; the help card should say "Share, then Add to Home Screen" without naming a browser. Still **[verify]** on a real device.
- Not in the pages read, kept as **[verify]**: `navigator.standalone` (legacy iOS flag), the iPadOS "desktop UA" heuristic (`platform === 'MacIntel'` and `maxTouchPoints > 1`). Both are used in the example code and marked there.
- Menu wording differs by language, so avoid screenshots-only instructions (web.dev warning).

## Project implications
- Install button: hidden by default, shown only after the event; never show it when `display-mode: standalone` matches.
- iOS help card: show when platform is iOS and not installed; dismissible; remember dismissal in `localStorage` (device-local, fine to lose).
- Do not rely on browser install UI in code paths (wrapper-ready rule from skill `native-wrapper-judgment`).

Example: ../examples/03-install-button-flow/
