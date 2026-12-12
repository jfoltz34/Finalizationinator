# 04. Accessibility and VoiceOver

Source: https://developer.apple.com/design/human-interface-guidelines/accessibility
Source: https://developer.apple.com/design/human-interface-guidelines/voiceover
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/{accessibility,voiceover}.json
Read on: 2026-12-12

## Accessibility page
- **Text size**: support enlargement of **at least 200 percent**. iOS defaults: 17 pt default, 11 pt minimum for system text styles. On the web: `rem` units, no fixed-height text containers, layouts that stack at large sizes (Layout page: "horizontally adjacent views may need to stack vertically").
- **Contrast** (HIG table, from WCAG AA): text up to 17 pt needs **4.5:1**; 18 pt needs 3:1; bold text of any size 3:1. If default contrast is lower, provide a higher-contrast scheme when **Increase Contrast** is on; check light and dark. Prefer system colours.
- **Colour is never the only signal**: add icon or shape (our have / missing / needs-verification badges carry text and icon).
- **Control size**: iOS default **44x44 pt**, minimum 28x28 pt. Padding: about **12 pt** around bezeled controls, **24 pt** around unbezeled ones.
- **Gestures**: use the simplest; **offer alternatives** ("if you use a swipe gesture to dismiss a view, also make a button available").
- **Voice Control / Full Keyboard Access / Switch Control**: label every element; do not override system shortcuts.
- **Cognitive**: minimise time-boxed UI (auto-dismiss timers); prefer explicit dismissal. Our toasts must not auto-dismiss errors.
- **Reduce Motion**: replace x/y/z transitions with **fades**, tighten springs, avoid animating into and out of blurs, avoid animating depth. Web: `prefers-reduced-motion`.
- **Assistive Access**: break multistep workflows into one interaction per screen; **"Always ask for confirmation twice"** for actions that are hard to recover from. Basis for our two-stage Approve (review screen, then confirm sheet).

## VoiceOver page
- Provide labels for every key element; keep them current. Describe meaningful images; hide decorative ones (`alt=""`, `aria-hidden`).
- Charts/infographics need a concise description and accessible interaction.
- **Titles and headings are navigation.** The title is the first thing announced on arrival; make it unique and descriptive. Use accurate section headings (the rotor navigates by heading).
- **Grouping and order**: VoiceOver follows reading order (top to bottom, leading to trailing). Group an image with its caption so they are read together; describe visual-only relationships.
- **Announce visible changes** so the person's mental map stays right (web: `role="status"` / `aria-live="polite"`; move focus on screen changes).
- Support the rotor: real headings, links, form controls.

## Web mapping used in our specs
| HIG | Web implementation |
|---|---|
| Unique title on arrival | One `h1` per screen; on route change, move focus to the `h1` (`tabindex="-1"`) and update `document.title` |
| Group related items | Document row = one `li` with a single accessible name "NAME, status, source" and one primary control |
| Announce changes | `role="status"` region for pack counts, job progress; `role="alert"` only for errors that block |
| Two-step confirm | `<dialog>` modal (note 07) |
| Alternatives to gestures | Visible Back button; swipe-back is a bonus |
