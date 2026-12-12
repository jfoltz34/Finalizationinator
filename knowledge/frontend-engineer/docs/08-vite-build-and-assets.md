Source: https://vite.dev/guide/ , https://vite.dev/guide/build , https://vite.dev/guide/assets , https://vite.dev/guide/env-and-mode
Read from: https://raw.githubusercontent.com/vitejs/vite/main/docs/guide/index.md ; https://raw.githubusercontent.com/vitejs/vite/main/docs/guide/build.md ; https://raw.githubusercontent.com/vitejs/vite/main/docs/guide/assets.md ; https://raw.githubusercontent.com/vitejs/vite/main/docs/guide/env-and-mode.md
Read on: 2026-12-12

# Vite: build, assets and env for this PWA

## Facts (from the repo docs as of today; "this major" is the version in `main`)
- Two parts: a dev server with HMR on native ESM, and a build command (bundler: **Rolldown**) producing optimized static assets. Requires **Node 20.19+ or 22.12+**.
- `index.html` is source: Vite follows `<script type="module" src>` and `<link href>` and rebases URLs; no `%PUBLIC_URL%` placeholders. Root defaults to the project dir.
- Default production target: Baseline Widely Available as of a date fixed per major; for this major **Chrome >= 111, Edge >= 111, Firefox >= 114, Safari >= 16.4**. `build.target` can change it (lowest `es2015`). Vite does **not** add polyfills.
- Assets imported from source get **hashed file names**; assets smaller than `assetsInlineLimit` are inlined as base64 data URLs. Files in `public/` are copied to the dist root **unhashed** and must be referenced by absolute root path (`/icon.png`). Prefer importing assets unless you need an unhashed name.
- `base` config sets the public path; `"./"` makes URLs relative. `import.meta.env.BASE_URL` exposes it.
- Dynamic-import failures emit `vite:preloadError` (`event.payload` has the error; `preventDefault()` suppresses the throw). After a deploy old chunks may be gone, so the doc says to serve the **HTML with `Cache-Control: no-cache`**.
- Chunking is configured via `build.rolldownOptions.output.codeSplitting`. The build page's multi-page example lists several `.html` entry points under an `input` key, shown at the top level of `defineConfig` in that snippet **[verify the correct config path (likely `build.rolldownOptions.input`) against the installed version]**; this app is single-page so it isn't needed.
- Env: only variables prefixed `VITE_` are exposed to client code via `import.meta.env`, statically replaced at build time. Built-in: `MODE`, `BASE_URL`, `PROD`, `DEV`, `SSR`.

## For this project
- **Secrets never use the `VITE_` prefix** (Claude key, GitHub PAT, session secret live only in Netlify Functions env). A `VITE_` variable is public by design.
- Output to `dist` and let Netlify publish it; `public/` holds `manifest.webmanifest`, icons and `sw.js` (needs a stable name, which is why it is in `public/` and not imported). `public/sw.js` is on the agents' deny-list (CLAUDE.md).
- Hashed JS/CSS can be `immutable`; HTML and `sw.js` `no-cache` (matches the doc's advice and skill `web-performance`).
- Code-split the Console and the PDF generator with dynamic `import()`. Handle `vite:preloadError` by prompting "Update available, reload" to line up with the service-worker update flow (skill `service-worker-offline`).
- Safari >= 16.4 floor matches iOS PWA push minimum (16.4) mentioned in `mobile-platform-quirks`.
- Chunk-size budgets (150 KB gzip initial JS) are measured, not documented by Vite: add a CI size check.
- A PWA plugin or workbox is **not** assessed here; the project hand-writes `sw.js`.
