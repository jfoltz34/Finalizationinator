Source: https://github.com/material-components/material-web/tree/main/docs/components (rendered at https://material-web.dev/components/)
Read from: https://raw.githubusercontent.com/material-components/material-web/main/docs/components/{fab,dialog,chip,button,tabs}.md
Read on: 2026-12-12

# M3 component notes from the Material Web docs

Material Web gives behaviour, ARIA and token names. Exact dimensions (e.g. 80 dp nav bar) come from m3.material.io, which was unreachable: those values in example 03 are **[verify]**.

**Gap: there is no `navigation-bar` or `navigation-rail` page in material-web/docs (404).** Material Web has tabs only. So the app's navigation bar is custom HTML/CSS (as in example 03), built to M3 specs verified elsewhere, with correct semantics (`<nav aria-label>`, `aria-current="page"` on the active destination).

## FAB (fab.md)
- Types: FAB, small FAB, large FAB, extended FAB (icon + label, or label only). `lowered` attribute reduces elevation.
- Must have an icon (font icon, svg or img). **Icon-only FAB needs `aria-label`.** Extended FAB uses its `label` for accessibility.
- Our primary action: extended FAB "New document pack" (label visible, so no aria-label gap).

## Buttons (button.md)
- Five types: elevated, filled, filled tonal, outlined, text. Use `aria-label` only when the label needs to be more descriptive.
- Disabled buttons are not keyboard-focusable by default; `soft-disabled` keeps them focusable (useful in toolbars for discoverability). Follow ARIA guidance on when to use it.
- Component tokens e.g. `--md-filled-button-container-shape`.

## Chips (chip.md)
- Four types: assist, filter, input, suggestion. Chip sets need `aria-label` or `aria-labelledby`; chips with terse labels get their own descriptive `aria-label`.
- Filter chips (removable variant exists) fit the country/dosage-form filters. `soft-disabled` exists on chips too.

## Dialogs (dialog.md)
- Behave like `<dialog>`; close with `<form method="dialog">`; `show()`/`close()` return Promises resolving after the animation; button `value` becomes `returnValue`.
- Labelled by the headline; add `aria-label` when there is none.
- **`type="alert"` maps to `alertdialog`**: use for messages needing a response, e.g. confirmations. Our Approve confirmation is an alert dialog; its container defaults to `--md-sys-color-surface-container-high`, headline `headline-small`, supporting text `on-surface-variant` `body-medium`.

## Tabs (tabs.md)
- Primary and secondary tabs. Tab container default `surface`, active indicator `primary`, icon colour `on-surface-variant`, shape `corner-none`.
- **Every tab needs `aria-controls` pointing at a `role="tabpanel"`, labelled by `aria-label`/`aria-labelledby`.** `aria-label` on `<md-tabs>` and on icon-only tabs.

## Spec sheet checklist (cross-platform-design skill)
Each component spec lists shared behaviour, iOS variant, Android variant, states (default, hover, focus, active, disabled, loading, error), a11y notes. The pages above supply the a11y and token lines for the Android variant only.
