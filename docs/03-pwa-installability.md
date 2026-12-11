# 03 — PWA installability on iPhone and Android, and when to use Capacitor

> Sources to re-read before building: MDN "Making PWAs installable", "Web app manifest", "Offline and background operation";
> web.dev install criteria; WebKit blog. Could not be fetched from the research environment on 2026-12-11; **[verify]** version-specific details.

## 1. What every browser needs
1. **HTTPS** (Netlify provides it; `localhost` is allowed in dev).
2. **Web app manifest** linked from every page: `<link rel="manifest" href="/manifest.webmanifest">`
3. A **service worker** registered at the site root (scope `/`) for offline use. Recent Chromium no longer strictly requires a fetch handler to be installable, but we need one for offline anyway.

### Minimal manifest
```json
{
  "name": "Supplement Export QA",
  "short_name": "Export QA",
  "id": "/",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#0b5394",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "screenshots": [
    { "src": "/screens/narrow.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow" },
    { "src": "/screens/wide.png", "sizes": "1920x1080", "type": "image/png", "form_factor": "wide" }
  ]
}
```
Serve it with `Content-Type: application/manifest+json` (set in `netlify.toml`).

## 2. Android (Chrome, Edge, Samsung Internet)
- Chromium's criteria: `name` or `short_name`, 192 px and 512 px icons, `start_url`, `display` of `standalone`/`fullscreen`/`minimal-ui`, `prefer_related_applications` not true, served over HTTPS.
- Chromium fires **`beforeinstallprompt`**. Save the event and show our own "Install app" button; call `prompt()` on click. Listen to `appinstalled`.
- With `screenshots` and `description`, Chrome shows a richer install sheet.
- Installed PWAs get a WebAPK (real app-drawer icon, shows in Android settings).

## 3. iPhone / iPad (iOS & iPadOS)
- **No install prompt and no `beforeinstallprompt`.** Users install through **Share → Add to Home Screen**, in Safari and (since iOS 16.4) in other iOS browsers such as Chrome and Edge. Show a one-time help card on iOS explaining this (detect iOS + `!navigator.standalone`).
- Add `<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png">`. iOS still prefers it over manifest icons.
- `display: standalone` is honoured; add `<meta name="apple-mobile-web-app-status-bar-style" ...>` if needed.
- Web Push works **only for Home-Screen web apps** (iOS 16.4+) and only after a user gesture.
- Storage: Safari can evict script-writable storage for sites not used for 7 days. Home-Screen apps are treated separately but **keep the server as the source of truth** (Blobs/GitHub) and the device as a cache.
- No Background Sync and no periodic sync on iOS. Retry outstanding work when the app opens.
- In the EU, Apple reversed its 2024 plan to remove Home-Screen web apps; they still work **[verify current iOS behaviour]**.

## 4. Service worker strategy for this app
- **Precache** the app shell (HTML, CSS, JS, icons) with a versioned cache name; delete old caches in `activate`.
- **Network-first** for `/api/*` GETs (regulations, tariff lookups) with a cached fallback, and show "offline — data from {date}".
- **Never cache** `/api/agents/*`, `/api/auth/*`, or anything with a session cookie (no-store).
- Offer an update banner: new SW `installed` → "Reload to update" → `skipWaiting` + `clients.claim()`.
- Document packs generated offline are drafts and must be re-validated online before export.

## 5. When would we need a native wrapper (Capacitor)?
Use **Capacitor** (wraps the same web code in a native iOS/Android shell) only if one of these becomes a requirement:

| Need | PWA on iOS | PWA on Android | Capacitor |
|------|-----------|----------------|-----------|
| Listing in the App Store / Play Store, MDM distribution | No | Possible through a TWA | Yes |
| Reliable background tasks or sync | No | Limited | Yes |
| NFC, Bluetooth, HealthKit, advanced file system | No | Partial (Web NFC/Bluetooth) | Yes |
| Barcode scanning | Camera + JS library (iOS Safari lacks `BarcodeDetector`) | `BarcodeDetector` | Native plugin |
| Push notifications | Home-Screen apps only, iOS 16.4+ | Yes | Yes |
| In-app purchases | No | No | Yes |

**Recommendation:** a PWA is enough for a QA documentation tool. Keep the code wrapper-friendly (no hard-coded origins, feature-detect APIs) so Capacitor can be added later. Note App Store guideline 4.2: a thin website wrapper can be rejected, so a Capacitor build needs real native value.
