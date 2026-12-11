---
name: pwa-manifest-install
description: 'Make the app installable on Android and iPhone: web app manifest, icons, install prompts and iOS Add to Home Screen. Use when working on the manifest, icons, install UI or install bugs.'
---
# Manifest and installability (details: [03](../../../docs/03-pwa-installability.md))

- HTTPS, `<link rel="manifest" href="/manifest.webmanifest">` on every page, served as `application/manifest+json`.
- Manifest: `name`, `short_name`, `id`, `start_url`, `scope`, `display: "standalone"`, `theme_color`, `background_color`, icons 192 + 512 + a 512 `maskable`, `screenshots` (narrow + wide) and `description` for Chrome's richer install sheet.
- **Android/Chromium:** capture `beforeinstallprompt`, show our own Install button, call `prompt()` on click, listen for `appinstalled`.
- **iOS/iPadOS:** no prompt event. Show a dismissible help card ("Share → Add to Home Screen") when on iOS and `!navigator.standalone`. Add `apple-touch-icon` (180 px).
- Detect installed mode with `matchMedia('(display-mode: standalone)')`.
- Verify in Chrome DevTools → Application → Manifest, and on real devices.
