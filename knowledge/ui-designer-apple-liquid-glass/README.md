# Knowledge: ui-designer-apple-liquid-glass (Sable)

Built 2026-12-12. Everything below comes from pages read in that session; nothing is filled from memory unless flagged **[verify]**.

## Docs
| File | Summary |
|---|---|
| `docs/01-liquid-glass-principles.md` | What Liquid Glass is for, regular vs clear, do/don't, what the web can and cannot reproduce |
| `docs/02-navigation-components.md` | Tab bar, toolbar, sheet rules and how they map to Products/Countries/Packs/Console and Approve |
| `docs/03-color-and-dark-mode.md` | Colour on glass, dark mode, decisions for our tokens |
| `docs/04-typography-layout-icons.md` | SF Pro sizes, safe areas, 44 pt targets, SF Symbols and app icon caveats for a PWA |
| `docs/05-accessibility-on-glass.md` | Contrast thresholds (Apple + WCAG), reduced motion, our worst-backdrop method |
| `docs/06-web-implementation-notes.md` | MDN: backdrop-filter and the backdrop-root trap, preference queries, forced colours, color-mix, @supports |

## Examples
| Folder | Summary | Verified |
|---|---|---|
| `examples/01-glass-tabbar-fallbacks/` | Toolbar + tab bar + sheet, 6 states x light/dark, Playwright screenshots | Yes (Chromium) |
| `examples/02-contrast-checker/` | Node WCAG checker over worst-case backdrops, reads the token file | Yes, incl. failing case |
| `examples/03-ios-tokens/` | iOS token overrides (`tokens.css`) | Yes (used by 01 and 02) |

## Sources read (all on 2026-12-12)
- Apple HIG JSON: materials, color, typography, dark-mode, accessibility, tab-bars, toolbars, sheets, layout, app-icons, sf-symbols (`https://developer.apple.com/tutorials/data/design/human-interface-guidelines/<slug>.json`)
- Apple technology overviews: `.../documentation/technologyoverviews/liquid-glass.json`, `.../adopting-liquid-glass.json` (read via the `tutorials/data` JSON)
- MDN (raw from `mdn/content`, path `files/en-us/web/css/reference/...`): backdrop-filter, prefers-reduced-transparency, prefers-contrast, forced-colors, forced-color-adjust, prefers-reduced-motion, prefers-color-scheme, color-mix, @supports
- WCAG understanding docs (raw from `w3c/wcag`): 1.4.3 contrast-minimum (20/), 1.4.11 non-text-contrast (21/), 2.5.8 target-size-minimum (22/)

## Gaps (facts stay [verify])
- Apple's system colour RGB values: tables came through empty in the JSON; no claim made.
- Apple's corner-radius values, glass blur radii, exact material opacities: not published in what I read; our numbers are project choices.
- Apple's "Applying Liquid Glass to custom views" / SwiftUI `glassEffect` docs: not read.
- Browser support tables (caniuse/MDN compat): not in the markdown source; Safari/Firefox support for `prefers-reduced-transparency` and prefixed `backdrop-filter` are **[verify]**.
- SF Symbols licence for web use; Dynamic Type from web in iOS Safari; Liquid Glass or dark/tinted treatment of PWA home-screen icons: **[verify]**.
- Real device behaviour (iOS Safari rendering of glass, performance): not tested; only Chromium.
- Pixel-level check that CSS output matches the checker's composite maths was not done.
