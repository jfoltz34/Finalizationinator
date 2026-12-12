# 05. Gestures, buttons and layout

Source: https://developer.apple.com/design/human-interface-guidelines/gestures
Source: https://developer.apple.com/design/human-interface-guidelines/buttons
Source: https://developer.apple.com/design/human-interface-guidelines/layout
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/{gestures,buttons,layout}.json
Read on: 2026-12-12

## Gestures
- People expect standard gestures to behave the same everywhere. Do not give tap/swipe an app-unique meaning and do not invent a gesture for a standard action.
- Respond immediately; show feedback that tracks the gesture.
- Custom gestures only when necessary, and they must be discoverable and learnable.
- **"Use shortcut gestures to supplement standard gestures, not replace them."** The HIG's own example: apps with hierarchical navigation provide a **Back button in the top toolbar**, and may add a swipe-from-the-edge shortcut while keeping the button.
- Avoid conflicts with system gestures (edge swipes). For us: no horizontal scroller that starts at the left screen edge, and no custom edge-swipe handler. The iOS system swipe-back stays untouched in Safari; in the installed app the visible Back button is the guaranteed path.

## Buttons
- Hit region **at least 44x44 pt**; space between buttons so they are distinguishable.
- Roles: primary (accent, default, Return), destructive (red), normal. **No primary on a destructive action.**
- Prefer **full-width** buttons for the primary action; if two share a row, same height and short text; at most two text buttons side by side.
- Button content describes the result; loading/disabled states must be visible.

## Layout
- Align to make scanning easier; indent for hierarchy; **progressive disclosure** to reduce clutter (our document row shows status; detail on the next screen).
- **Safe areas**: content must not sit under the Dynamic Island, home indicator, toolbar or tab bar. Web: `env(safe-area-inset-*)` with `viewport-fit=cover` (repo skill `mobile-platform-quirks`).
- **Be prepared for text-size changes**: stack adjacent items, let rows grow, do not crop text.
- Size classes: compact vs regular width; adapt (iPad regular width gets a sidebar option).
- Preview at largest and smallest layouts and with larger text.
- Controls vs content: distinct control layer (Liquid Glass; Sable decides the look). Extend background content beneath bars.

## Decisions
| Decision | Basis |
|---|---|
| Every pushed screen has a visible Back button labelled with the previous title; no custom swipe handler | Gestures: supplement, not replace |
| Pack rows and chips scroll vertically only; horizontal scrollers (filter chips) are inset from the left edge by the margin and never full-bleed to the edge | Gestures: avoid conflicts with system edge gestures [verify on device] |
| Touch targets 44 CSS px minimum with 12 px gaps | Buttons; Accessibility |
| Primary action is a full-width button at the bottom of the content, above the tab bar | Buttons |
