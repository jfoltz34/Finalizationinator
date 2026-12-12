Source: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter ; .../At-rules/@media/prefers-reduced-transparency ; .../@media/prefers-contrast ; .../@media/forced-colors ; .../Properties/forced-color-adjust ; .../@media/prefers-reduced-motion ; .../@media/prefers-color-scheme ; .../Values/color_value/color-mix ; .../At-rules/@supports
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/css/reference/{properties/backdrop-filter,properties/forced-color-adjust,at-rules/@media/prefers-reduced-transparency,at-rules/@media/prefers-contrast,at-rules/@media/forced-colors,at-rules/@media/prefers-reduced-motion,at-rules/@media/prefers-color-scheme,at-rules/@supports,values/color_value/color-mix}/index.md
Read on: 2026-12-12

# Web implementation notes (MDN)

## backdrop-filter
- Blurs or colour-shifts what is painted *behind* the element, so the element or its background must be at least partly transparent.
- Takes filter functions: `blur() saturate() brightness() contrast()` ... and lists can be combined. `none` turns it off.
- **Backdrop root gotcha**: it only filters pixels up to the nearest backdrop root. These create a root: `<html>`, an ancestor with `filter`, `opacity < 1`, `mask`/`clip-path`, `mix-blend-mode`, another `backdrop-filter`, or `will-change` of any of those. So a parent with `opacity: .9` makes the glass blur only its own parent's content. **Design rule: no `opacity`, `filter`, `mask` or `will-change: opacity` on ancestors of glass bars; fade with background-colour alpha instead.** Related: our `.glass` bars use `position: fixed` directly under `body`.
- Browser support table was not in the markdown; Safari still needs `-webkit-backdrop-filter` in older versions **[verify]**, so write both.
- Performance: MDN page does not discuss it; skill rule stands (few blurred layers, no glass on glass). Measure on a mid-range phone **[verify]**.

## Preference media queries
| Feature | Values | Notes from MDN |
|---|---|---|
| `prefers-reduced-transparency` | `no-preference`, `reduce` | Marked **experimental**; follows OS setting (iOS: Settings > Accessibility > Display & Text Size > Reduce Transparency; macOS: Reduce transparency; Windows transparency effects). Cross-browser support not read **[verify]**. |
| `prefers-contrast` | `no-preference`, `more`, `less`, `custom` | `custom` matches forced-colour palettes. |
| `forced-colors` | `none`, `active` | UA forces `color`, `background-color`, `border-color`, `outline-color`, SVG fill/stroke to system colours; **`box-shadow` and `text-shadow` forced to none, non-URL `background-image` forced to none, `color-scheme` forced to `light dark`**; UA draws text backplates. System colours you set are respected: use `Canvas`, `CanvasText`, `ButtonText`, `Highlight`, `HighlightText`. |
| `forced-color-adjust` | `auto`, `none`, `preserve-parent-color` | Opt-out only to *improve* contrast for users, not to keep brand colours. Note: it does not add roles; UA colours follow native element semantics, so `<div role=button>` is not forced to `ButtonText`. Use real `<a>`/`<button>`. |
| `prefers-reduced-motion` | `no-preference`, `reduce` | Drop non-essential transitions. |
| `prefers-color-scheme` | light/dark | Set `color-scheme: light dark` so UA controls follow. |

**Fallback stack (what example 01 does):** one rule block for `(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)` switching to solid tokens and `backdrop-filter: none`; a forced-colours block with system colours and border/outline instead of shadow; and `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` for engines without the property. (The skill's single-property `@supports not (backdrop-filter: ...)` test would wrongly fall back in a WebKit that only has the prefixed form; MDN documents `not` and `or` combinations in `@supports`.) Because an unknown media feature makes that query false but does not break the list, old browsers simply ignore it.

## color-mix()
- `color-mix(in <space>, c1 p1, c2 p2)`. Default space is oklab. If percentages sum below 100% the result gets an alpha multiplier; mixing with `transparent` is the way to get a translucent version of a token: `color-mix(in srgb, var(--color-surface) 72%, transparent)`.
- MDN advises sRGB only to match device/software behaviour; for perceptual mixing use oklab. For glass alpha we **do** want sRGB because browsers composite alpha in sRGB, and the checker's maths assumes it.
- Our tokens avoid `color-mix` for the glass body (`rgb(r g b / alpha)` with a space-separated triplet token is simpler and works in more engines) and use `color-mix` only for the selected-tab capsule.
