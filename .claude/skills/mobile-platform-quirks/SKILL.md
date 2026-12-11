---
name: mobile-platform-quirks
description: 'Handle iOS Safari and Android Chrome differences in a web app: safe areas, viewport, storage, push, gestures. Use when something behaves differently on iPhone and Android, or when building mobile layouts.'
---
# Mobile platform quirks

- Viewport: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`; pad with `env(safe-area-inset-*)`; use `dvh`/`svh` instead of `100vh`.
- iOS: no `beforeinstallprompt`, no Background Sync; Web Push only for Home-Screen apps (16.4+) after a user gesture; storage can be evicted, so the server (Blobs/GitHub) is the source of truth; no `BarcodeDetector` (use a JS library).
- Android: system back / predictive back must map to in-app navigation (History API); `beforeinstallprompt` exists; WebAPK install.
- Inputs: font-size ≥ 16 px to stop iOS zoom on focus; correct `inputmode`/`autocomplete`.
- Page lifecycle: on `visibilitychange` → visible, refresh jobs and data; don't depend on timers while hidden.
- Test on real devices for every release, not just emulation.
