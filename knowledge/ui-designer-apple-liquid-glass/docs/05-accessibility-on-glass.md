Source: https://developer.apple.com/design/human-interface-guidelines/accessibility ; https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum ; https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast ; https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/accessibility.json ; https://raw.githubusercontent.com/w3c/wcag/main/understanding/20/contrast-minimum.html ; https://raw.githubusercontent.com/w3c/wcag/main/understanding/21/non-text-contrast.html ; https://raw.githubusercontent.com/w3c/wcag/main/understanding/22/target-size-minimum.html
Read on: 2026-12-12

# Accessibility rules that bind glass design

## Thresholds
| Item | Minimum | Origin |
|---|---|---|
| Text up to 17 pt, any weight | 4.5:1 | Apple Accessibility table (WCAG AA) |
| Text 18 pt+, or bold | 3:1 | Apple table; WCAG large text = 18 pt or 14 pt bold (about 24 px / 18.5 px), 1.4.3 |
| UI components and meaningful graphics (icon, focus ring, state) vs adjacent colour | 3:1 | WCAG 1.4.11 |
| Custom text colours, aim | 7:1 | Apple Dark Mode page |
| Touch target | 44 x 44 pt default | Apple; WCAG 2.5.8 minimum is 24 x 24 CSS px, 2.5.5 enhanced 44 x 44 |

WCAG notes: thresholds are not rounded (4.499 fails); use the colours from CSS, not anti-aliased pixels; very thin lines may look fainter than their nominal contrast (so avoid hairline icon strokes on glass). Inactive controls are exempt from 1.4.11.

## Apple rules to copy
- If the default does not reach the minimum, provide a higher-contrast scheme when Increase Contrast is on; check both light and dark.
- Colour is never the only signal: add shapes/icons.
- Targets: about 12 pt padding around bezelled elements.
- Gestures need an on-screen alternative (e.g. a Cancel button as well as swipe-to-dismiss).
- **Reduce Motion**: reduce auto and repeating animation, tighten springs, replace x/y/z movement with fades, "avoid animating into and out of blurs".
- Reduce Transparency / Increase Contrast can remove or modify glass effects: standard components adapt, custom ones must be tested.
- Assistive Access: confirm twice for hard-to-recover actions (our Approve commit goes to production: use a two-step confirm).

## Our glass contrast method (project decision, not from WCAG)
WCAG measures text against its background, but behind glass the background is whatever scrolls underneath. We therefore: (1) composite each glass layer (tint at its alpha) over the **eight corners of the sRGB cube** (white, black, and the six saturated primaries/secondaries); since blur and saturate cannot leave that cube, and contrast is monotone per channel, the worst case sits at a corner; (2) require the pair to pass at its worst corner. See example 02. Limits: it ignores the extra luminosity adjustment the real system applies and any text drop shadows; it is conservative for text, so a pass is a real pass. If a pair fails, raise glass alpha (not text weight) or move the text off glass.
- Never put paragraphs on glass; only labels, titles, buttons.
- Focus: 3 px ring in the text colour plus a 2 px halo of the opposite colour so it is ≥ 3:1 on any backdrop; not hidden under the sticky bars (WCAG 2.4.11, `accessibility-wcag` skill).
- Reflow at 320 px: bars shrink; tab labels single words; test 200% zoom.
