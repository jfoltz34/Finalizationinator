Source: https://github.com/material-components/material-web/blob/main/docs/theming/README.md (also color.md, shape.md, typography.md in the same folder; rendered at https://material-web.dev)
Read from: https://raw.githubusercontent.com/material-components/material-web/main/docs/theming/README.md, https://raw.githubusercontent.com/material-components/material-web/main/docs/theming/color.md, https://raw.githubusercontent.com/material-components/material-web/main/docs/theming/shape.md, https://raw.githubusercontent.com/material-components/material-web/main/docs/theming/typography.md
Read on: 2026-12-12

# M3 theming on the web: the token model

**Answer:** Material is expressed as CSS custom properties in three layers. We set `--md-sys-*` and `--md-ref-typeface-*` once on `:root`; components read them.

## Layers
| Layer | Prefix | What it holds | Project use |
|---|---|---|---|
| Reference | `--md-ref-typeface-brand`, `--md-ref-typeface-plain` | concrete values (font family) | Set to `Roboto, system-ui`. Material Web says: if you keep the default, you must load Roboto (400/500/700). |
| System | `--md-sys-color-*`, `--md-sys-typescale-*`, `--md-sys-shape-*` | roles and decisions | The Android token overrides under `[data-platform="android"]` in `src/styles/tokens.css`. |
| Component | e.g. `--md-filled-button-container-shape` | per-component attributes (not prefixed `comp`) | Only for deliberate exceptions, e.g. an error-coloured button. |

Material Web does **not** support `--md-ref-palette` or `--md-sys-motion` tokens (stated in the doc). Motion tokens are therefore ours to define (see 04 and the example 03 `--motion-emphasized`).

## Colour tokens
- Naming: `--md-sys-color-<role>`; every role has an `on-<role>` partner "for content color with accessible contrast".
- Roles: primary, secondary, tertiary, error (each with `-container` and `on-` partners); neutral: background, surface, surface-bright, surface-dim, surface-container, -container-lowest/-low/-high/-highest, outline, outline-variant. Surface tokens take `on-surface` or `on-surface-variant` for content.
- The doc recommends generating schemes with the Material Theme Builder Figma plugin or `@material/material-color-utilities` (see 02). Not hand-picked hex.

## Shape tokens
`--md-sys-shape-corner-{none,extra-small,small,medium,large,extra-large,full}`. "Cut" corners are not supported.

## Typescale tokens
- "Typeface" = family + weight; "typescale" = family, size, line-height, weight together.
- Roles display / headline / title / body / label, each in small, medium, large. Tokens: `--md-sys-typescale-<scale>-<size>-{font,size,line-height,weight}`. Class form: `.md-typescale-<scale>-<size>`.
- To change all families, set the two `--md-ref-typeface-*` tokens rather than every typescale font.

## For this project
- Light/dark scheme blocks are emitted by the example 01 script; the app maps its semantic roles (`--color-bg`, `--color-surface`, `--color-primary`...) onto `--md-sys-color-*` in the android variant. Status roles (success, warning) are **not** in the M3 role list read here; they need our own tokens with their own contrast checks.
