# 01 Android document-pack flow spec

Goal: one flow (product > destination > required documents > fix gaps > export pack), same information architecture as iOS, with Android chrome and back behaviour per window size class. Sources: docs/01, 02, 03, 05, 06; project skill interaction-design.

## Screens (shared IA)
1. Packs home (start destination): list of products and recent packs; FAB "New document pack".
2. Choose product > 3. Choose destination(s) (chips, multi-select) > 4. Pack detail: documents grouped Have / Missing / Needs verification, each with source and last-verified date > 5. Document detail (sheet or pane) > 6. Export pack.

## Navigation per window size class
| Class | Chrome | Layout | Pack detail / document detail |
|---|---|---|---|
| Compact (< 600) | bottom navigation bar: Packs, Regulations, Console (3 items) | single pane, top app bar with Up (not on Home) | document detail = modal bottom sheet (own history entry) |
| Medium (600-839) | navigation rail (start edge) | single pane for wizard steps; list-detail on pack detail if height not compact | document detail in a side pane; if height compact, bottom sheet |
| Expanded (>= 840) | navigation rail | list-detail: documents list + document detail side by side; wizard in a centred panel | detail pane selection replaces the sheet; no history entry per selection [verify with team] |
Resize rule: layout changes only; stack, selection and sheet state persist (doc 02).

## Back stack
Home > Choose product > Choose destination > Pack detail > (Document sheet). Each is one History entry. Back pops one level; Up arrow = Back; Home has no Up. Sheet open: back closes sheet. Export in progress: back opens a "Stop export?" dialog (history entry kept) rather than silently abandoning. Deep link to a pack: synthetic stack Home > Pack detail. Switching bar/rail tabs: top-level switch, stack per tab [verify decision, ADR candidate for docs/design/decisions.md].
Tablet to compact on resize with document pane open: becomes the sheet state without pushing a new entry only if it already was an entry; otherwise keep pane content inline [verify].

## States and copy (ux-microcopy)
- Empty Packs: "No document packs yet. Choose a product and a destination to start one." Button: "New document pack".
- Missing document row: "Certificate of free sale: missing" + "Add document". Unverified: "Needs verification" (never implies legal certainty).
- Error: "openFDA didn't respond. Showing data from 10 Dec. Try again" (snackbar with Retry action only if non-blocking).
- Export button: "Export pack"; success snackbar "Pack exported".

## Accessibility
Targets >= 48 dp; TalkBack order: top bar, heading, status summary ("3 of 8 documents ready"), list, FAB last; each row announces name, status word (not colour only), source date; large-font layout stacks row actions below text; sheet and dialog focus trap and return.

Not runnable: this is a specification; the back behaviour it relies on is demonstrated in ../02-history-back-stack-demo (verified).
