# Knowledge folder: ux-designer-apple-hig (Wren)

Apple Human Interface Guidelines applied to this PWA on iPhone and iPad. Notes are written from sources actually read on 2026-12-12; every decision cites the HIG or MDN note behind it.

## Docs
| File | Summary |
|---|---|
| `docs/01-navigation-tab-bars-sheets.md` | Tab bars (never hide or disable tabs, badges, overflow), sheets (buttons, one at a time, detents, grabber), searching (one place, visible scope). |
| `docs/02-alerts-action-sheets-confirmation.md` | Alert vs action sheet, button titles, default-button rules, button roles, feedback rules; decisions for the Approve confirmation. |
| `docs/03-writing-feedback-loading-entry.md` | Writing rules (verbs, no "we", empty states, errors), loading, entering data. |
| `docs/04-accessibility-voiceover.md` | 200% text, contrast table, 44 pt targets and spacing, Reduce Motion, confirm-twice, VoiceOver titles/grouping/announcements, web mapping. |
| `docs/05-gestures-buttons-layout.md` | Back button first and swipe as a bonus, custom-gesture limits, roles, safe areas, text-size changes. |
| `docs/06-onboarding-and-standalone-mode.md` | HIG onboarding plus MDN display modes, `display-mode`, iOS install facts (per-browser data, 16.4), what could not be read. |
| `docs/07-dialog-element-modal-sheet.md` | MDN `<dialog>`: `showModal()`, inert background, focus, `closedby`, the `cancel` event and why it cannot be relied on to block Escape. |

## Examples
| Folder | Summary | Status |
|---|---|---|
| `examples/01-document-pack-flow/` | Product, destination, pack flow: navigation model, screen states, empty and error copy, VoiceOver order, `flow.json` plus 8 rule tests. | Verified (`node --test`, 8 pass) |
| `examples/02-approve-confirm-sheet/` | Approve-and-deploy sheet: exact copy, focus and Escape behaviour, red-flag variant; HTML prototype and Playwright test. | Verified (10 checks pass in Chromium) |
| `examples/03-add-to-home-screen-card/` | iOS install help card: placement, copy, dismissal rules, a11y; decision logic with 9 tests. | Verified (`node --test`, 9 pass); on-device wording [verify] |

## Sources read (all on 2026-12-12)
Apple HIG (JSON mirror `https://developer.apple.com/tutorials/data/design/human-interface-guidelines/<slug>.json`, canonical `https://developer.apple.com/design/human-interface-guidelines/<slug>`): tab-bars, sheets, alerts, action-sheets, onboarding, writing, accessibility, voiceover, entering-data, feedback, loading, gestures, buttons, layout, searching, navigation-and-search (index only).

MDN via `https://raw.githubusercontent.com/mdn/content/main/files/en-us/...` (canonical `https://developer.mozilla.org/en-US/docs/...`):
- `web/html/reference/elements/dialog`
- `web/api/htmldialogelement/showmodal`
- `web/api/htmldialogelement/cancel_event`
- `web/css/reference/at-rules/@media/display-mode`
- `web/progressive_web_apps/manifest/reference/display`
- `web/progressive_web_apps/guides/installing`
- `web/progressive_web_apps/how_to/create_a_standalone_app`

Repo (for project facts): `CLAUDE.md`, `docs/decisions.md` (ADR-001), `docs/03-pwa-installability.md`, `docs/06-agent-console.md`, `docs/07-agent-console-security.md`, the skills named in the notes.

## Gaps (facts that stay [verify])
- **HIG pages not read:** `modality`, `progress-indicators`, `toolbars`, `navigation-bars`, `typography` (Dynamic Type), `materials`, `motion`, `launching`, `managing-accounts`, `settings`, `search-fields`. Dependent facts (large titles collapsing, progress indicator choice, Dynamic Type size tables) are not asserted here.
- **HIG JSON drops inline links**, so a few sentences read "see ." That does not change the rules quoted.
- **HIG says nothing about the web.** Mappings to HTML/ARIA/`<dialog>` are my design judgement, marked as decisions.
- **`navigator.standalone`**: MDN path returned 404 in the mirror; relied on only through the repo's `docs/03`. **[verify on device]**
- **Safari's current Share and "Add to Home Screen" menu wording** (newest iOS): no readable official source. Copy in example 3 is **[verify on device]**.
- **iPadOS desktop-class user agent detection** (touch points trick): from general practice, not read in a source here. **[verify on device]**
- **Safari focus return after `<dialog>` close, swipe-back with the sheet open, VoiceOver behaviour of `<dialog>`**: not testable here (Chromium only). Test on a real iPhone before release (QA).
- **Whether the 44 px / swipe-back-safe left-edge rule holds in iOS standalone with horizontal chip scrollers**: **[verify on device]**.
- **Unreachable per brief:** developer.apple.com HTML pages (empty; JSON used), web.dev, w3.org (WCAG numbers come from the repo skill `accessibility-wcag` and the HIG contrast table).
