Source: https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Cascading_variables/Using_custom_properties ; https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/env
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/css/guides/cascading_variables/using_custom_properties/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/css/reference/values/env/index.md
Read on: 2026-12-12

# Design tokens as custom properties, and safe-area insets

## Custom properties
- Declare with `--name: value` (case sensitive: `--my-color` and `--My-color` differ); read with `var(--name)`. They **inherit** and take part in the cascade.
- Declare tokens once on `:root`; override on a subtree or an attribute selector to theme. That is the mechanism for `[data-platform="ios"]` / `[data-platform="android"]` overrides in `tokens.css` (skill `design-tokens-visual`): only redefine the tokens that differ (radius, type ramp, surface).
- `var(--x, fallback)`: everything after the first comma is the fallback; it is used when `--x` is undefined or invalid, **not** to support browsers without custom properties.
- `var()` works in property **values** only: not in selectors, property names or media/container query conditions. So breakpoints cannot be tokens; platform and theme switches use attribute selectors and `prefers-*` media queries.
- `@property` can type a custom property, set `initial-value` and turn inheritance off. Not needed for v1 tokens; browser support not checked **[verify]**.

## `env()` and safe areas
- `env(safe-area-inset-top|right|bottom|left, fallback)` yields `0` on rectangular viewports with nothing occupying space, otherwise a positive px value. Case-sensitive names per MDN's text, but the example also shows an uppercase name used with a fallback; use lowercase.
- Page's own recipe for a sticky footer: `padding: 1em 1em calc(1em + env(safe-area-inset-bottom));`.
- Also documented: `safe-area-max-inset-*` (static maxima), `keyboard-inset-*` (VirtualKeyboard API), `titlebar-area-*` (desktop PWA `window-controls-overlay`), `preferred-text-scale`.
- **Not on this page:** `viewport-fit=cover` is required in the viewport meta for the insets to be non-zero on iPhone. That comes from the skill `mobile-platform-quirks` **[verify against an official page]**.

## For this project
```css
:root { --safe-bottom: env(safe-area-inset-bottom, 0px); --tabbar-h: 56px; }
.tabbar { padding-bottom: var(--safe-bottom); }
main { padding-bottom: calc(var(--tabbar-h) + var(--safe-bottom)); }   /* keeps focus clear of the sticky bar (2.4.11) */
```
(Illustrative; not run.) Define the `env()` reads as tokens so components don't repeat them.
