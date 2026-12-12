# 06. Onboarding, "Add to Home Screen" and the standalone experience

Source: https://developer.apple.com/design/human-interface-guidelines/onboarding
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/onboarding.json
Source: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/display-mode
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/css/reference/at-rules/@media/display-mode/index.md
Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/display
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/progressive_web_apps/manifest/reference/display/index.md
Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/progressive_web_apps/guides/installing/index.md
Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Create_a_standalone_app
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/progressive_web_apps/how_to/create_a_standalone_app/index.md
Read on: 2026-12-12

## HIG onboarding rules
- Onboarding should be "fast, fun, and **optional**", and happens after launch, not as part of it.
- **Teach through interactivity**; prefer **context-specific tips** near the relevant UI over one big flow.
- A prerequisite flow must be brief. A separate tutorial should be skippable; if skipped, **don't present it again on later launches**, but keep it findable (help, account or settings).
- Keep content about **our app**, not how to use the device. (Tension: the Add to Home Screen card does teach a system gesture; keep it to three short steps and make it dismissible. Recorded as a design judgement.)
- Postpone non-essential setup; give defaults.
- Request permissions/ratings after people have experienced the app.
- Don't put licence text in onboarding.

## MDN: display modes and detection
- Manifest `display` values: `fullscreen`, `standalone`, `minimal-ui`, `browser` (default). Fallback chain `fullscreen` -> `standalone` -> `minimal-ui` -> `browser`. The browser may override.
- `standalone`: looks like a native app; the browser **excludes UI for controlling navigation** (no URL bar, no back button) but may keep a status bar.
- MDN: "If you don't have your own navigation elements, use `minimal-ui`" for multi-page apps. We choose `standalone` (repo `docs/03`), so **we must supply in-app navigation**.
- `@media (display-mode: standalone)` reflects the **actual** mode, which can differ from the manifest. Same via `window.matchMedia('(display-mode: standalone)')`. The manifest `display` has **no effect when the PWA is not installed**.
- Use the media query to show UI only in standalone (an in-app Back button) or only in browser (the install card).

## MDN: installing on iOS
- "The 'Add to home screen' user interface installs a PWA on Safari on iOS."
- Installation from **other iOS browsers** works from **iOS/iPadOS 16.4**; before that only Safari.
- **Installed PWAs are specific to the browser that installed them; instances installed from different browsers do not share data.** Other browsers cannot see the installed status. So the card must say "install from the browser you will keep using", and our server (Blobs/GitHub) remains the source of truth.
- iOS: an installed PWA appears in App Library, not in Settings; long-press the icon to remove (deleting the icon deletes the PWA).
- It "still effectively runs in a browser window, even if the usual browser UI elements such as the address bar and back button aren't visible".

## Not covered by what I could read
- `navigator.standalone` (the iOS-specific property): the MDN page path returned 404 in the mirror. The repo already relies on it (`docs/03`, skill `pwa-manifest-install`), so use `matchMedia('(display-mode: standalone)')` **and** `navigator.standalone`, and mark the latter **[verify on device]**.
- Exact current wording of Safari's Share menu on the newest iOS: not in any source I could read. **[verify on device]** before shipping the card copy.

## Standalone-mode design consequences
| Situation | Design | Basis |
|---|---|---|
| No browser back button in standalone | Every pushed screen has a visible top-left Back button labelled with the previous title; shown always in standalone, and also in the browser (harmless, consistent) | MDN standalone; HIG Gestures (button plus optional swipe) |
| Back stack mapped to History API | `pushState` per screen so the system swipe-back and our button agree | repo skill `mobile-platform-quirks` |
| Install card | Only when iOS, not standalone, not dismissed | MDN display-mode; HIG onboarding |
| Card findable later | "Install on iPhone or iPad" row in the Help area | HIG onboarding |
| Data after install | State is server-side; never rely on localStorage surviving or being shared between Safari and the installed app | MDN installing |
