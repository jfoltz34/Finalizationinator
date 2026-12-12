Source: https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html ; .../target-size-minimum.html ; .../focus-not-obscured-minimum.html ; .../focus-appearance.html
Read from: https://raw.githubusercontent.com/w3c/wcag/main/understanding/20/focus-visible.html ; .../understanding/22/target-size-minimum.html ; .../22/focus-not-obscured-minimum.html ; .../22/focus-appearance.html
Read on: 2026-12-12

# WCAG 2.2: focus and target size (Understanding docs)

| SC | Level | Requirement (from the Understanding page) | What we do |
|----|-------|-------------------------------------------|------------|
| 2.4.7 Focus Visible | AA | Each focusable item has a visible keyboard focus indicator; must not be time-limited. Authors must provide at least one mode where focus is visible. Indicators are non-text content, so 1.4.11 (3:1) also applies. | `:focus-visible { outline: 3px solid var(--color-focus); outline-offset: 2px }` on every control, including on glass. |
| 2.4.11 Focus Not Obscured (Minimum) | AA (new in 2.2) | A focused item must be at least **partly** visible. Sticky footers, sticky headers and non-modal dialogs are the usual offenders; a sticky cookie banner that entirely covers a focused item fails. Passing ways: make the banner modal, use scroll padding so it doesn't overlap, or close on focus loss. Semi-transparent/blurred overlays can also obscure. | Tab bar / toolbars are sticky: reserve space (padding on the scroller equal to the bar height + safe-area). Test Tab through long lists with the tab bar and install banner showing. |
| 2.4.13 Focus Appearance | AAA | Indicator area at least that of a 2 CSS px perimeter of the component; 3:1 contrast change; simplest: solid 2 px outline. | Not required, but a 3 px solid outline satisfies the intent and is cheap. |
| 2.5.8 Target Size (Minimum) | AA (new in 2.2) | Targets at least **24 by 24 CSS px**. Exceptions: **Spacing** (undersized targets with a 24 px circle around each not touching another target/circle), **Equivalent** (another control does the same and meets size), **Inline** (links in sentences), **User agent control** (unmodified), **Essential**. | Buttons/links in toolbars >= 44 px (mobile guidance; 2.5.5 Enhanced uses 44 by 44); never rely on the Spacing exception for primary actions. |

## Notes
- Target Size says authors are encouraged to meet 24 px even where spacing would excuse them.
- The 2.4.11 page mentions sticky layers, modal banners and scroll padding in prose; I did not find a CSS recipe on the page. `scroll-padding-block` on the scroll container is the usual CSS technique, **[verify]** it against the Techniques list before citing it as the sufficient technique.
- Contrast numbers (1.4.3, 1.4.11) are in the skill `accessibility-wcag`; I did not re-read those pages here.
