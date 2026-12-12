Source: https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event ; /Web/API/BeforeInstallPromptEvent ; /Web/API/BeforeInstallPromptEvent/prompt ; /Web/API/Window/appinstalled_event ; /Web/Progressive_web_apps/Guides/Making_PWAs_installable
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/{api/window/beforeinstallprompt_event,api/beforeinstallpromptevent,api/beforeinstallpromptevent/prompt,api/window/appinstalled_event,progressive_web_apps/guides/making_pwas_installable}/index.md
Read on: 2026-12-12

# Custom install button (MDN)

- `beforeinstallprompt` fires when the browser decides the site is installable; timing not guaranteed (usually page load). **Non-standard and experimental.** MDN advises the `<install>` element or `navigator.install()` where supported, with `beforeinstallprompt` as fallback. Feature-detect all; hide the button by default.
- Handler: `event.preventDefault()` (suppresses the browser's own UI on some platforms), keep the event, reveal our button.
- `prompt()` must be called from a user action and **only once per event instance**. Returns a promise of `{ outcome: "accepted" | "dismissed", platform }`.
- `appinstalled` fires after successful install (not cancelable).
- Chromium installability: `name` or `short_name`; icons incl. 192 and 512; `start_url`; `display`/`display_override`; `prefer_related_applications` false or absent; HTTPS (or localhost). Recommended `id`. Every page links the manifest.
- Android: only Chrome with GMS and Samsung Internet install as WebAPK; Firefox, Edge, Opera (and non-GMS Chrome) add a browser-badged shortcut. `description` and `screenshots` in the manifest enrich the install prompt on Android only.
- Install detection: `matchMedia('(display-mode: standalone)')` (project skill pwa-manifest-install).
- iOS has no event; separate help card (owned by the iOS design).
Spec and runnable state machine: examples/03-install-button-flow.
