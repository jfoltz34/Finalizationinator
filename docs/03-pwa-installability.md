# 03 — PWA installability on iPhone and Android, and when to use Capacitor

> Sources to re-read before building: MDN "Making PWAs installable", "Web app manifest", "Offline and background operation";
> web.dev install criteria; WebKit blog. Could not be fetched from the research environment on 2026-12-11; **[verify]** version-specific details.

## 1. What every browser needs
1. **HTTPS** (Netlify provides it; `localhost` is allowed in dev).
2. **Web app manifest** linked from every page: `<link rel="manifest" href="/manifest.webmanifest">`
3. A **service worker** registered at the site root (scope `/`) for offline use. Recent Chromium no longer strictly requires a fetch handler to be installable, but we need one for offline anyway.

### Manifest (as shipped in `public/manifest.webmanifest`; screenshots omitted until real ones exist)
```json
{
  "name": "Supplement Export QA",
  "short_name": "Export QA",
  "id": "/",
  "start_url": "/",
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

## 4. Service worker strategy for this app (Supabase Auth build)
Implemented in `public/sw.js` (human-reviewed changes only; `security-expert` reviews).

| Request | Worker does |
|---|---|
| Page shells `/`, `/auth/`, `/agents/`, `/how-it-works/`, `/resources/`, `/guide/` (navigations) | **Network-first**, cache fallback offline. Precached at install |
| `/assets/*` (hashed Vite bundles), `/icons/*`, `/manifest.webmanifest` | **Cache-first**, filled at install (bundles referenced by the shells) and at runtime |
| `/api/**` | **Not intercepted** (no `respondWith`): straight to the network, never stored |
| Cross-origin (Supabase, Google) | Not intercepted |
| Any request with an `Authorization` header, any non-GET, any `Range` | Not intercepted |
| `/auth/` with a query other than exactly `?mode=signin|signup|forgot` (so `callback`, `reset`, `mfa`, `?code=`) | Not intercepted |
| Responses that are not 200, are redirected, or say `Cache-Control: no-store` or `private` | Never stored |

- The offline experience is the page shells plus a message; data comes from the network (the regulatory data is not cached by the worker in this build; the old `/api/ecfr|fda|hts` cache was dropped because every `/api/**` call now needs a Bearer token).
- Update flow: the new worker installs and waits. `registerSW()` shows "A new version is available" with Reload / Later. Reload posts `'skipWaiting'`; the worker calls `skipWaiting()`, `activate` deletes old caches and calls `clients.claim()`, the page reloads once on `controllerchange`. First install shows no banner. The app also calls `registration.update()` when it returns to the foreground.
- `BUILD_ID` in `sw.js` names the caches (`shell-<id>`, `assets-<id>`). Bump it when the worker's rules change. Pages are network-first, so an unbumped id does not serve stale pages.
- Document packs created offline are drafts; re-validate online before export.
- Headers (netlify-engineer): `sw.js` and HTML `Cache-Control: no-cache`; `/assets/*` immutable; manifest `application/manifest+json`.
- Kill switch: to retire the worker, ship a `sw.js` that unregisters itself at the same URL **[verify in a test]**; deleting the file does not remove it from devices.

### Front-end API (`src/pwa/`)
| Import | Use |
|---|---|
| `registerSW({ force?, onUpdate? })` from `src/pwa/register.js` | Call once per page. No-op in dev unless `force`. Returns the registration or `null`. `onUpdate(apply)` replaces the built-in banner |
| `showInstallHelp()` from `src/pwa/install-help.js` | iOS card "tap Share, then Add to Home Screen"; shown only on iOS, not installed, not dismissed |
| `initInstallPrompt()` from `src/pwa/install-help.js` | Android/Chromium Install button via `beforeinstallprompt` |

Both modules import `src/pwa/pwa.css` (class-based, no inline styles, so CSP `style-src 'self'` holds). Pages need `<link rel="manifest" href="/manifest.webmanifest">`, `<meta name="theme-color" content="#0b5394">` and `<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png">`.

### Auth in the installed app
Sources: Supabase PKCE flow (https://supabase.com/docs/guides/auth/sessions/pkce-flow), Supabase passwordless docs (token hash with PKCE), `knowledge/pwa-mobile-expert/docs/06-storage-eviction-and-background.md`. Items marked **[verify]** need a real-device check before release.

1. **Tokens live in `localStorage`** (supabase-js default). Nothing auth-related is in the service worker or cookies.
2. **Storage separation.** The browser tab and the installed app may not share `localStorage`. On iOS the Home Screen app has its own storage, separate from Safari **[verify]**; on Android Chrome a WebAPK normally shares the Chrome profile storage **[verify]**. Expect to sign in again after installing; say so in the install help.
3. **PKCE needs the same browser context.** Supabase: the code verifier is stored where the flow started, so the code exchange "must be initiated on the same browser and device where the flow was started". Consequence: a sign-up confirmation or reset link started in the installed app but opened from the email app lands in the default browser, where `exchangeCodeForSession` fails.
4. **Email links open in the default browser**, not the installed app, on iOS (always) and on Android unless link capturing hands them to the WebAPK **[verify]**. Mitigations: (a) the sign-up and reset screens say "open the link, then return to the app and sign in with your password"; (b) after confirmation the callback page shows a plain "Email confirmed, you can sign in" state without needing a session; (c) preferred for reset: owner changes the email templates to a token-hash link (`{{ .SiteURL }}/auth/?mode=reset&token_hash={{ .TokenHash }}&type=recovery`) and the page calls `verifyOtp({ token_hash, type })`, which does not need the stored verifier (Supabase passwordless docs; applies to recovery and signup templates **[verify]**). Needs frontend-engineer and the owner's dashboard change.
5. **Google sign-in from standalone mode** is a top-level navigation away from our origin. On iOS the app may show an in-app browser sheet or leave to Safari, and the return may not reach the standalone window **[verify]**; on Android the WebAPK opens a Custom Tab and returns to the app on redirect **[verify]**. Mitigation: keep email + password as a first-class path, and if the return lands in Safari, the callback page says "Signed in in the browser. Open the app and sign in with your email and password" **[verify wording with ux-microcopy]**.
6. **Eviction.** Safari deletes script-written storage for sites unused for 7 days of browsing; whether Home Screen apps are exempt is **[verify]**. Result: a signed-out app after a long gap. The server is the source of truth, so nothing is lost; the user signs in again. Calling `navigator.storage.persist()` after sign-in is a harmless hint, not a guarantee.
7. **Never cached.** The worker never sees `/auth/?mode=callback`, `?mode=reset` or `?code=` URLs, Supabase calls or Bearer requests, so a cached page can never replay an auth code or token.
8. **Real-device checklist** (each release): iPhone Home Screen app: password sign-in, sign-out, relaunch stays signed in; Google sign-in round trip; email confirmation link from Mail; reset link. Android Chrome WebAPK: same four. Record the results in the release sign-off.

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
