# 01. Installability and the web app manifest

Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable
Also: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/{id,icons,start_url,scope,display,screenshots,name,short_name}
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/progressive_web_apps/guides/making_pwas_installable/index.md and .../manifest/reference/<member>/index.md; web.dev: https://raw.githubusercontent.com/GoogleChrome/web.dev/main/src/site/content/en/learn/pwa/web-app-manifest/index.md (canonical https://web.dev/learn/pwa/web-app-manifest)
Read on: 2026-12-12

## Answer first
A page is installable in Chromium (Chrome, Edge, Samsung Internet) when it is served over HTTPS (or localhost/127.0.0.1) and links a manifest with all of the members below. A service worker is **not** required for installability; MDN calls it "not a requirement" but common. We still need one for offline.

## Required by Chromium (MDN)
| Member | Rule |
|---|---|
| `name` or `short_name` | at least one |
| `icons` | must contain a 192 px and a 512 px icon |
| `start_url` | required |
| `display` and/or `display_override` | required |
| `prefer_related_applications` | `false` or absent |

`id` is not required but MDN says "always include an id". The manifest must be linked from **every page** with `<link rel="manifest" href="...">`.

## Members that matter here
- **`id`**: URL-shaped identity, same origin as `start_url`; a fragment is dropped; if absent or invalid, `start_url` is used. Use a leading `/` (our `"id": "/"` resolves to `https://<origin>/`). A manifest whose `id` matches an installed app **updates** it, even if `start_url` moved; a different `id` is a **different app**. Changing `id` later therefore forks the install base. Pick it once.
- **`start_url`**: a hint; must be same-origin; relative values resolve against the manifest URL. Do not put user-identifying data in it (MDN privacy note: fingerprinting). `/?source=pwa` for launch analytics is allowed but MDN warns it is also a fingerprinting surface; our docs use it: keep it a constant, never a user id.
- **`scope`**: prefix match on path; end it with `/`. If `scope` is missing or `start_url` falls outside it, scope falls back to `start_url` minus filename/query/fragment. Off-scope pages still show the app-like window, but with URL-bar UI.
- **`display`**: `fullscreen` -> `standalone` -> `minimal-ui` -> `browser` is the fallback chain; default is `browser`. We use `standalone`.
- **`icons`**: only `src` is required per icon; give `sizes` and `type` (MDN: `type` helps the browser skip unsupported formats). `purpose` is a case-sensitive, space-separated list: `any` (default), `maskable`, `monochrome`. Icon fetching is governed by the page CSP `img-src` (our CSP has `img-src 'self' data:`, so icons must be same-origin).
- **Maskable icon (web.dev)**: square, at least 512x512, the logo inside a **safe zone circle of radius 40 % of the width**; otherwise Android shrinks the icon onto a white background. Test with maskable.app.
- **`screenshots`** + **`description`**: on **Android only**, these turn Chrome's small install bar into the richer sheet (MDN). Each screenshot: `src`, `sizes`, `type`, `form_factor` (`narrow` | `wide`), `label` (MDN recommends a label on every one for accessibility).
- **`name` / `short_name`**: `short_name` is used where space is tight (home screen, switcher). Ours: "Supplement Export QA" / "Export QA".

## Project implications
1. Keep the manifest in `public/manifest.webmanifest`; `netlify.toml` must serve it as `application/manifest+json` (the example verifies the header on a local server).
2. Ship icons 192, 512, a separate 512 maskable entry (web.dev's example lists the maskable icon as its own entry with `"purpose": "maskable"`; our reason for not sharing one file is that a logo padded for the safe zone looks small when used as `any`, which is our inference, not a source statement) and a 180 px `apple-touch-icon`.
3. The manifest is public: no secrets, no per-user values.
4. Chromium decides installability itself, and the check can take seconds (web.dev). Verify with DevTools > Application > Manifest, or the example's CDP calls `Page.getAppManifest` and `Page.getInstallabilityErrors`.

## Not confirmed from sources read
- Exact current Chrome criteria page (web.dev "install-criteria") returned 404 in the web.dev repo path I tried: **[verify]** against https://web.dev/articles/install-criteria or Chrome docs.
- Whether Chrome still needs a `fetch` handler: MDN's list does not include it; treat as not required **[verify]**.

Example: ../examples/01-manifest-icons-check/
