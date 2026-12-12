# Example 1: iOS document-pack flow (product, destination, pack)

**Goal:** a step-by-step flow spec for iPhone/iPad with screen states, empty and error states, VoiceOver order and the HIG basis for each choice. `flow.json` is the machine-readable form; `validate.test.mjs` checks the rules a reviewer would otherwise check by eye.

**Files:** `flow.json`, `validate.test.mjs`, this README.

## Navigation model
Tab bar (Products, Countries, Packs, Console) at the bottom, always visible except under a modal (HIG Tab bars). The flow runs as a **navigation stack inside the Products tab**: Products -> Product details -> Destinations -> Document pack. Each pushed screen has a **visible Back button** labelled with the previous title (needed in standalone, where the browser has none; HIG Gestures: button first, swipe is a bonus). **Export** is a **sheet** (HIG Sheets: simple task, then return to the parent). The Packs tab lists saved packs and opens the same Document pack screen.

## Steps

| # | Screen | Primary action | Leads to |
|---|---|---|---|
| 1 | Products (large title, search, list) | Open a product row; or "Add product" | 2 |
| 2 | Product details: name, dosage form chip (gummy, capsule, softgel), key flags from dosage-form compliance (gelatin, E171, colours) | "Choose destination" | 3 |
| 3 | Destinations: search field with scope text "Search countries", grouped list (Europe, Asia), multi-select rows with a check icon **and** text state | "Continue" (disabled until one is chosen) | 4 |
| 4 | Document pack: summary counts, then three groups ordered by urgency: **Missing**, **Needs verification**, **Have**. Each row: document name, destination, source link, "last verified" date | "Export pack" | 5 |
| 5 | Export sheet: format (PDF, DOCX), Cancel at top-left | "Export pack" | back to 4 with a confirmation line |

Why this order: Missing first because that is the work to do (HIG Layout: progressive disclosure, important first; Writing: "most important information first"). Rows show status as **icon + word**, never colour alone (HIG Accessibility).

## Screen states (full copy in `flow.json`)

| Screen | Loading | Empty | Error |
|---|---|---|---|
| Products | skeleton rows, status "Loading products" | "No products yet. Add a product to start a document pack." [Add product] | "Products didn't load. Check your connection, then try again." [Try again] |
| Product details | skeleton | "This product has no dosage form yet..." [Choose dosage form] | "This product didn't load. Go back and open it again." |
| Destinations | skeleton | search has no match: "No country matches that search..." [Clear search] | "Countries didn't load. Try again." |
| Destinations, none selected | n/a | Continue disabled; helper text "Choose at least one destination to continue." (HIG Entering data: Next only when required data exists) | n/a |
| Document pack | cached pack shown at once; "Checking requirements for the destination" | "No rule pack for this destination yet. Ask regulatory affairs to add one." [Choose another destination] | non-blocking: "Rules for this destination didn't load. Showing the last saved version from 10 Dec." [Try again]. Shows cached data; no modal (HIG Alerts: no alert for server problems, show cached data plus a quiet label) |
| Document pack, unsigned | n/a | n/a | banner "Draft. A QA lead has not signed off these requirements." Export is still allowed; the exported cover page repeats "Draft" (repo rule: QA sign-off, `last_verified`) |
| Export sheet | "Preparing the document pack" | "Nothing to export..." | "The document pack didn't export. Try again." |

Tone: no "we", no "oops", no exclamation (HIG Writing). Status text uses `role="status"` (polite); only blocking errors use `role="alert"`.

## VoiceOver order (DOM order = reading order)
Back button ("Back, Products"), the `h1` title, content in the sequence above, the primary action, then the tab bar. On each push, move focus to the new `h1` so VoiceOver announces the screen title first (HIG VoiceOver: "The title is the first information someone receives"). A document row is **one element** with the label "Certificate of free sale, Japan, missing, source FDA, verified 11 Dec" and one action (open detail); the source link is inside the detail, not a second stop in the list (HIG VoiceOver: group related elements). Selection count on Destinations is a `role="status"` line: "2 destinations selected". The full order per screen is in `flow.json` (`voiceOverOrder`).

## Gestures and layout
- Rows scroll vertically; no horizontal scroller touches the left screen edge, so the system swipe-back is not broken (HIG Gestures; **[verify on device]**).
- Primary button is full width above the tab bar, 44 px or more tall, inside the safe area (HIG Buttons, Layout).
- At large text sizes the dosage chip and name stack vertically; rows grow (HIG Layout: text-size changes).

## Why this is good
Maps one decision to one HIG note (docs 01 to 05), has an explicit empty and error state on every screen, never hides a tab, never uses colour alone, and its rules are executable.

Verified: `cd knowledge/ux-designer-apple-hig/examples/01-document-pack-flow && node --test validate.test.mjs` on Node v22.23.5: 8 tests, 8 pass, 0 fail.
