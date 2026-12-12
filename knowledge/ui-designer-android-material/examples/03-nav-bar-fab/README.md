# 03: M3 navigation bar + extended FAB from tokens

**Goal:** show the Android variant's chrome in plain HTML/CSS using the generated tokens, rendered at 360x640 in light and dark.

**Files:** `index.html` (uses `../01-color-scheme-from-seed/colors.css`), `screenshot.cjs`, `screenshot-light.png`, `screenshot-dark.png`.

**Why it is good:** `<nav aria-label>` with `aria-current="page"`, always-visible labels, 48px min touch targets, 3px primary focus ring, pill indicator in `secondary-container`, nav bar on `surface-container`, FAB in `primary-container` with a visible label; bottom padding via `env(safe-area-inset-bottom)` (docs/04); transition removed under `prefers-reduced-motion`. Icons are decorative (`aria-hidden`).

**[verify]:** dimensions (80px bar, 64x32 indicator, 56px FAB, 16px corner, 250ms emphasized easing) come from memory of M3 specs; m3.material.io was unreachable. Check before treating as spec.

Verified: `node screenshot.cjs` (Playwright Chromium) -> `ok`; two ~32 KB PNGs written; dark screenshot inspected visually.
