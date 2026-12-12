Source: https://developer.android.com/develop/ui/compose/components/dialog ; .../snackbar ; .../bottom-sheets ; https://github.com/material-components/material-web/blob/main/docs/components/dialog.md
Read from: developer.android.com `.md.txt` pages; https://raw.githubusercontent.com/material-components/material-web/main/docs/components/dialog.md
Read on: 2026-12-12

# Components used in our flows

| Component | Official guidance | Our use |
|---|---|---|
| Dialog | Interruptive; for confirming an action, requesting input, picking options. Alert dialog slots: icon, title, text, dismiss button, confirm button; `onDismissRequest` covers outside tap/back. | **Approve and deploy** confirmation (high-stakes, ADR-001): title, text (N files, `main`, live app updates), Cancel + confirm. |
| Snackbar | Brief, non-interrupting feedback at the bottom; disappears after seconds; may carry an action (Undo); use for action confirmation, network status, submit success. | "Pack exported", "You're offline". Never for Approve results or errors needing a decision. |
| Modal bottom sheet | Secondary content at bottom; state shown/hidden programmatically; remove from composition when hidden. | Filters, document details, share/export options. |
| Navigation bar / rail | See 02. | Primary chrome. |

Material Web `<md-dialog>` (web equivalent): behaves like `<dialog>`; sections headline / content / actions; closes via `<form method="dialog">`; `returnValue` identifies the button; fires `cancel` on scrim click or Escape; focus trap on by default (`noFocusTrap` disables); `type="alert"` announces it as an alert dialog; give `aria-label` when no headline. Material Web repo status/maintenance is **[verify]**; our front end may use native `<dialog>` styled to M3 instead.
