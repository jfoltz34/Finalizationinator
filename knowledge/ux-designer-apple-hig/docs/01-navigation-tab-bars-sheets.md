# 01. Navigation: tab bars, sheets, searching

Source: https://developer.apple.com/design/human-interface-guidelines/tab-bars
Source: https://developer.apple.com/design/human-interface-guidelines/sheets
Source: https://developer.apple.com/design/human-interface-guidelines/navigation-and-search
Source: https://developer.apple.com/design/human-interface-guidelines/searching
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/{tab-bars,sheets,navigation-and-search,searching}.json
Read on: 2026-12-12

(The JSON drops inline links, so some sentences end "see ." Nothing here relies on those gaps.)

## Tab bars (HIG "Tab bars")
- A tab bar is for **navigation, not actions**. Actions on the current view belong in a toolbar. So "Export pack" and "Approve" never go in the tab bar.
- Keep it visible when moving between sections. Hiding it makes people forget where they are. The stated exception is a modal view covering it, "because a modal is temporary and self-contained". This allows the Approve sheet to cover the bar.
- Use few tabs. On iPhone, too many tabs push the trailing ones into a **More** tab; "avoid overflow tabs". Our four (Products, Countries, Packs, Console) fit.
- **Do not disable or hide tab buttons**, even when content is unavailable. "If a section is empty, explain why its content is unavailable." Consequence: if the Console is locked (not signed in), the tab stays and shows a sign-in empty state.
- Tab labels: single words where possible; icons from SF Symbols, filled variants preferred. On the web we cannot use SF Symbols; Sable supplies equivalent filled icons.
- Badges: red oval, only for **critical** information. Candidate: Console tab badge when a proposal is waiting for review. Do not badge for chat replies.
- Selected colour: avoid a tab accent that clashes with the content layer.
- Each tab keeps its own navigation state ("preserving the current navigation state within each section"). On the web this means per-tab history/scroll restore.
- iPadOS: tab bar sits near the top and can convert to a sidebar; HIG suggests five or fewer tabs by default.
- iOS: the bar floats above content on a Liquid Glass background (visual layer is Sable's job).

## Sheets (HIG "Sheets")
- A sheet is for "requesting specific information ... or presenting a simple task" that people complete before returning to the parent view.
- Buttons: **Cancel** (dismisses without saving), **Done** (completes), **Back** (previous step in a multi-step sheet; not for dismissing). If you show Done, pair it with Cancel or Back. Never show all three.
- iOS placement: Cancel on the **leading** edge of the top toolbar, Done on the **trailing** edge.
- **Only one sheet at a time.** If something inside a sheet needs another sheet, close the first.
- Complex or prolonged tasks: prefer a full-screen modal over a sheet. Consequence: the Approve **review** (file list plus diffs) is a full screen on the navigation stack; only the final **confirm** is a sheet.
- Detents: `large` (full) and `medium` (about half). Include a **grabber** on resizable sheets (it also works with VoiceOver). A sheet shown only at medium cannot be expanded.
- "Support swiping to dismiss a sheet" and, if there are unsaved changes when the swipe starts, confirm with an **action sheet**.
- iPad: prefer page or form sheet styles (centred, dimmed background).

## Navigation stack and search
- The HIG "Navigation and search" page is only an index of tab bars, sidebars, search fields, path controls and token fields. The rules we use live in the child pages.
- Searching: "If search is important, give it a primary position". Aim for **one clearly identified place** to search everything; per-section local search is fine as a filter. **Show the current scope** with placeholder text, a scope control or a title (for example "Search EU rules"). If you show recent searches, offer a way to clear them (privacy).

## Decisions for this project
| Decision | HIG basis |
|---|---|
| Four fixed tabs: Products, Countries, Packs, Console; none ever hidden or disabled | Tab bars: don't hide/disable; explain empty sections |
| Approve review = pushed screen; confirm = modal sheet | Sheets: simple task only; prolonged flows get full screen |
| Sheets have Cancel (leading) and one action (trailing/primary); no Back unless multi-step | Sheets: button rules |
| Regulation lookup has one search field with visible scope | Searching |
| Console tab badge only for "proposal waiting" | Tab bars: badges for critical info only |
