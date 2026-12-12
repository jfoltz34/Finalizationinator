Source: https://developer.apple.com/design/human-interface-guidelines/tab-bars ; https://developer.apple.com/design/human-interface-guidelines/toolbars ; https://developer.apple.com/design/human-interface-guidelines/sheets
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/tab-bars.json ; https://developer.apple.com/tutorials/data/design/human-interface-guidelines/toolbars.json ; https://developer.apple.com/tutorials/data/design/human-interface-guidelines/sheets.json
Read on: 2026-12-12

# Tab bar, toolbar, sheet (iOS)

## Tab bar (our four areas: Products, Countries, Packs, Console)
- Purpose: switch between top-level sections, preserving each section's navigation state. Actions on the current view belong in a toolbar, not here.
- On iOS it "floats above content at the bottom of the screen" on a Liquid Glass background.
- Do not hide it as you navigate deeper (people lose their place), except under a modal. Do not disable or remove tabs per context: an empty section stays and "explain why its content is unavailable".
- Few tabs; use single-word labels. Four tabs fits. If horizontal space is short iOS turns the trailing tab into "More": avoid reaching that.
- Icons above labels in compact width, beside in regular width; prefer filled symbols for consistency. (Selected state in our example uses a capsule + colour + weight, so it is not colour alone.)
- Badge: red oval with number or "!" only for critical info (e.g. a pending proposal in Console).
- Over bright, colourful content prefer a monochrome bar or an accent with enough differentiation.
- Optional: the bar can minimise on scroll (iOS API); on the web this is a progressive enhancement, off under reduced motion.

## Toolbar / navigation bar
- Three kinds of content: title, navigation (back, search), actions. In iOS a navigation-specific toolbar is a navigation bar.
- Titles: a word or short phrase, under about 15 characters; the app name is not a useful title.
- Standard Back and Close glyphs, not words "Back"/"Close" as text. Our PWA runs standalone with no browser chrome, so an in-app Back is required.
- Prefer symbols over text for common actions, but "always specify an accessibility label for each icon" (Adopting) = `aria-label` on icon buttons.
- Do not mix text and icon items inside one shared glass group; max about three groups; only one primary action, on the trailing side, tinted.
- iOS: large title collapses to a standard title on scroll.
- Don't paint your own bar background; let content and a scroll-edge scrim set it.

## Sheets
- For a focused task or a small piece of information; returning to the parent view on dismiss.
- Buttons: **Cancel** (or Close) dismisses without saving; **Done** completes/saves; **Back** goes a step back in a multi-step flow. Always pair Done with Cancel (or Back); never show all three.
- iOS placement: Cancel at the leading edge of the top toolbar, Done at trailing.
- Detents: large (full) and medium (about half); a grabber indicates resizability and also works with VoiceOver. Sheets support large automatically.
- Do not open a sheet from a sheet: close the first first.
- Avoid a top-leading label that looks like a page title (people then cannot tell how to dismiss).
- Liquid Glass era: bigger corner radius, half sheets inset from the screen edge; full height is more opaque.

## Mapping to this app
- Approve flow = sheet with Cancel leading, "Approve" trailing as the single tinted primary action; destructive choices as an action sheet in danger colour with confirmation. (Wording is for `ux-microcopy`/Wren.)
- Tab bar is covered, not hidden, while a modal sheet is open (matches the example's `data-state="sheet"`).
