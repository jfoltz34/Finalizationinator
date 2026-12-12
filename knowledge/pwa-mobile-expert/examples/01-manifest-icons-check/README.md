# Example 01: manifest and icons check

**Goal:** prove a manifest meets Chromium's installability members and that Chromium itself parses it, with no browser UI needed.

**Files**
- `public/manifest.webmanifest`, `public/index.html` (links manifest, `apple-touch-icon`, theme-color, viewport-fit=cover)
- `public/icons/*.png`: 192, 512, maskable 512 (motif inside the 40 % safe zone), 180 apple-touch, placeholder screenshot; produced by `make-icons.mjs` (zero-dependency PNG writer)
- `server.mjs`: tiny static server that serves the manifest as `application/manifest+json`
- `check.mjs`: pure `checkManifest()` (required: name/short_name, start_url, display, 192+512 icons, `prefer_related_applications` not true; recommended here: short_name, id, maskable, narrow screenshot, description, start_url inside scope), HTTP content-type check, every icon URL resolves to an image, then Chromium via CDP `Page.getAppManifest` and `Page.getInstallabilityErrors`.

**Why it is good** (docs/01): checks the exact required set from MDN, the maskable icon and `id`, serves the right MIME type (what `netlify.toml` must do), and asks the browser rather than trusting our own parser.

**Run:** `node check.mjs` (needs `playwright`, resolved from the global install; `npm i -D playwright` elsewhere).

Verified: `cd knowledge/pwa-mobile-expert/examples/01-manifest-icons-check && node check.mjs` printed `content-type: application/manifest+json`, `static check problems: []`, `chromium manifest parse errors: []`, `chromium installability errors: []`, then `OK` (Node 22.23.5, Playwright Chromium). Note: served from 127.0.0.1, which counts as secure for installability; production HTTPS is not tested here.
