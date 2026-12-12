# 02 Contrast checker for tokens on glass

**Goal:** fail the build when a text or UI colour drops below WCAG on any plausible backdrop behind glass.

**Files:** `check.mjs` (Node, no dependencies). It reads `../03-ios-tokens/tokens.css` (light block and `[data-theme="dark"]` block), composites glass layers (tint at alpha, then the selected-tab capsule) over all 8 sRGB-cube corners, and checks 4.5:1 for text and 3:1 for icons/focus ring, plus solid-fallback pairs (text, muted, primary, on-primary, success, warning, danger). Options: `--json`, `--tokens <file>`. Exit code 1 on any failure, so `qa-engineer` can run it in CI.

**Why it is good:** implements the WCAG relative-luminance formula and the thresholds from doc 05; uses a worst-case method stated openly with its limits; the numbers come from the real token file so design and code cannot drift. Success of the check also depends on opaque `--color-text-muted` (doc 03).

Verified:
- `node check.mjs` -> `32/32 pairs pass`, exit 0 (lowest margin: light danger text on sheet 4.73:1; black/white sanity case printed 21:1 for focus halo vs ring in dark).
- Negative test: `sed` copy of tokens with bar alpha 0.30 and muted `#8e8e93`, run with `--tokens` -> `26/32 pairs pass`, 6 FAIL lines, exit 1.
