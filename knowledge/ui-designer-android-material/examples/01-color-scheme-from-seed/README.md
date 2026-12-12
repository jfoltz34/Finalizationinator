# 01: light and dark M3 scheme from a seed colour

**Goal:** generate `--md-sys-color-*` tokens for light and dark from one seed, committed so the app needs no runtime colour maths.

**Files:** `generate.mjs` (generator), `resolve-hook.mjs` + `register.mjs` (Node workaround for the package's extensionless imports), `package.json`, `colors.css` (output), `scheme.json` (output, consumed by example 02).

**Why it is good:** follows docs/01 (token names, `on-` partner for every role, surface-container levels) and docs/02 (instance `MaterialDynamicColors` roles, `SchemeTonalSpot`). CSS supports `prefers-color-scheme` plus a `[data-theme]` override (docs/05). Seed `#1F6B5C` is an example, not the brand decision.

Verified: `cd knowledge/ui-designer-android-material/examples/01-color-scheme-from-seed && npm i && npm run generate` -> `seed #1F6B5C: 37 roles x 2 schemes -> colors.css, scheme.json`. (Do not commit `node_modules`.)
