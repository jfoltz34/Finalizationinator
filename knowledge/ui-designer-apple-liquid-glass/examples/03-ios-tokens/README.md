# 03 iOS design tokens (CSS custom properties)

**Goal:** the `[data-platform="ios"]` override layer for `src/styles/tokens.css` (skill `design-tokens-visual`): semantic colours light/dark, glass recipe inputs, type, space (4 px base), radii, targets, motion; increased-contrast override.

**Files:** `tokens.css` only. It is consumed by example 01 (rendered) and example 02 (validated).

**Notes**
- Glass body is a triplet + alpha token pair (`--glass-tint`, `--glass-alpha-bar|sheet|selected`) so the checker can read exactly what the CSS paints.
- Alphas differ by surface size: bars 0.72/0.80 (light/dark), sheets 0.86/0.90 (doc 01: text-heavy surfaces more opaque).
- `--glass-alpha-* : 1` under `prefers-contrast: more`.
- Dark values are listed twice (system dark and explicit `data-theme="dark"`) because plain CSS has no mixins; keep them identical. The checker reads the `data-theme` block.
- Radii are my choices, concentric-friendly (bar capsule 999px; sheet 28px); Apple's numeric radii were not read. Colour values are **not** Apple's system colours (doc 03).
- Type sizes follow the 17 pt body / 11 pt minimum / 34 pt large title read in the typography page.

Verified: file consumed by `node ../02-contrast-checker/check.mjs` (32/32 pass) and rendered by `node ../01-glass-tabbar-fallbacks/render.js` (computed backgrounds `rgba(255,255,255,0.72)` light and `rgba(28,28,30,0.8)` dark on the tab bar, `0.86`/`0.9` on the sheet). Not run through a CSS linter.
