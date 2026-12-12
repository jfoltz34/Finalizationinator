# Knowledge: ui-designer-android-material

Material 3 visual design for the Android variant. Notes come only from sources read on 2026-12-12.

## Docs
| File | Summary |
|---|---|
| docs/01-theming-tokens.md | ref/system/component token layers; colour, shape, typescale token names (Material Web docs) |
| docs/02-material-color-utilities.md | Seed -> scheme with `SchemeTonalSpot`; ESM import quirk in 0.4.0 |
| docs/03-components.md | FAB, buttons, chips, dialogs, tabs: a11y rules and default tokens; no nav-bar page exists |
| docs/04-android-edge-to-edge.md | Insets, system bars, gesture zones; PWA mapping marked [verify] |
| docs/05-android-dark-theme.md | Light/Dark/System choice, Force Dark, what to avoid |

## Examples (all run)
| Dir | Summary |
|---|---|
| examples/01-color-scheme-from-seed | Generator -> `colors.css` (37 roles, light + dark) |
| examples/02-contrast-check | 24 pairs x 2 schemes all pass (4.5:1 / 3:1) |
| examples/03-nav-bar-fab | Nav bar + FAB sample, Playwright screenshots |

## Sources read (all 2026-12-12)
- https://raw.githubusercontent.com/material-components/material-web/main/docs/theming/{README,color,shape,typography}.md
- https://raw.githubusercontent.com/material-components/material-web/main/docs/components/{fab,dialog,chip,button,tabs}.md
- npm `@material/material-color-utilities` 0.4.0 README and `.d.ts` files (registry.npmjs.org)
- https://developer.android.com/develop/ui/views/layout/edge-to-edge
- https://developer.android.com/develop/ui/views/theming/darktheme

## Gaps (facts stay [verify])
- **m3.material.io unreachable**: exact component specs (nav bar/rail dimensions, FAB sizes, shape and elevation values, type scale numbers, motion durations/easing, adaptive layout breakpoints, top app bar, bottom sheet, snackbar, predictive back) are not documented here.
- No `navigation-bar` / `navigation-rail` / `snackbar` / `bottom sheet` pages in Material Web docs.
- `material-foundation/material-color-utilities` main README, contrast-level semantics, and the Chrome edge-to-edge guide (developer.chrome.com), WebView dark-theme page not read.
- Web/PWA `theme-color` and manifest colour behaviour not read here (see pwa-mobile-expert's notes).
- Brand seed colour is undecided; `#1F6B5C` is a placeholder.
