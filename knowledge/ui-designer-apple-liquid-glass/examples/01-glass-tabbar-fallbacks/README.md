# 01 Glass toolbar, tab bar and sheet with fallbacks

**Goal:** show what a correct Liquid Glass bar looks like on the web, and that it degrades to solid surfaces under reduced transparency, increased contrast, forced colours and no `backdrop-filter`, in light and dark.

**Files**
- `index.html`: toolbar, four-tab bar (Products, Countries, Packs, Console), modal sheet (shown with `data-state="sheet"`); content has white, black and rainbow bands as worst-case backdrops.
- `glass.css`: the glass recipe and all fallbacks (uses tokens from `../03-ios-tokens/tokens.css`).
- `render.js`: Playwright (Chromium) renderer; emulates colour scheme, `forcedColors`, `contrast: more` via `page.emulateMedia`, `prefers-reduced-transparency` via CDP `Emulation.setEmulatedMedia`, and "no support" by renaming `backdrop-filter` in the served CSS so `@supports` genuinely fails.
- `shots/*.png` (390x760, DPR 1) and `shots/probe.json` (computed style actually applied per state).

**Why it is good** (notes)
- Glass only on bars and the sheet, never on content (doc 01); sheet is more opaque than bars (doc 01, Adopting); tab bar is covered, not hidden, under a modal (doc 02).
- Selected tab = capsule + colour + bold, not colour alone; 44 px targets; labelled icon buttons; focus ring with halo (docs 02, 05).
- Fallback block covers the three preference queries plus `@supports not (a or b)`; forced-colours uses system colours and borders because shadows are dropped (doc 06).
- No `opacity`/`filter` ancestors above glass (backdrop-root rule, doc 06). Motion off under `prefers-reduced-motion`.
- Known limit: in forced-colours mode the UA removes the coloured bands (background images), as MDN describes; that is expected.

Verified: `cd knowledge/ui-designer-apple-liquid-glass/examples/01-glass-tabbar-fallbacks && node render.js` ran in Chromium 158, produced 12 screenshots; `shots/probe.json` shows `backdrop-filter: blur(20px) saturate(1.8)` with translucent background only in the `glass` and `glass-sheet` states, and `none` with an opaque background in the reduced-transparency, increased-contrast, forced-colors and no-backdrop-filter states (each state's own media flag reads true). Screenshots for light-glass, dark-glass-sheet and light-forced-colors were viewed and looked as described. Not tested: real Safari/iOS (WebKit), where `prefers-reduced-transparency` support is **[verify]**.
