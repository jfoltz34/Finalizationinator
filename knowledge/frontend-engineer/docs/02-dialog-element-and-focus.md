Source: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/html/reference/elements/dialog/index.md
Read on: 2026-12-12

# The `<dialog>` element for the Approve sheet

## Facts from the page
- Open with **`showModal()`** (modal) or `show()` (non-modal). MDN recommends the methods over the `open` attribute; a dialog opened with `open` is **non-modal**.
- Modal dialogs make the rest of the page **inert**, render over a `::backdrop`, and are exposed as `aria-modal="true"`. With `showModal()` the browser provides the inertness; don't re-implement it.
- **Escape** closes a dialog opened with `showModal()` by default. If several modals are open, only the last closes. Before closing, a `cancel` event fires (Esc or `requestClose()`), which code can use to prevent closing; `close` fires after closing, however it happened.
- `closedby` (`any` | `closerequest` | `none`): default for `showModal()` is `closerequest` (Esc / back gesture / developer button). `any` adds click-outside "light dismiss". I read this on the page; **browser support not checked [verify]**.
- Initial focus: with `showModal()` focus goes to the **first focusable element** unless one has `autofocus`. MDN advises `autofocus` on the element the user will use first, or the close button, or the dialog itself when content is dynamic. **Do not put `tabindex` on `<dialog>`.**
- Always provide an explicit close/confirm/cancel button.
- `<form method="dialog">` closes the dialog on submit without submitting data; `returnValue` becomes the activated button's `value`. A `required` field blocks closing unless the button has `formnovalidate` or code calls `close()`.
- Style the backdrop with `::backdrop`.

## Focus return
This page does **not** state that focus returns to the opener on close. I tested Chromium only (example 3): it does return focus to the trigger. Keep a one-line fallback in the `close` handler (`trigger.focus()` if `document.activeElement` is `body`) and test on Safari/iOS and Firefox before release **[verify]**.

## For this project
- Approve publishes straight to `main` (ADR-001). Put `autofocus` on **Cancel**; make Approve a deliberate second action. Name the dialog (`aria-labelledby`) and describe the consequence (`aria-describedby`).
- Treat `returnValue === "approve"` as the only success path; Esc/backdrop/Cancel mean "no change".
- iOS uses a sheet look and Android a dialog look (`cross-platform-design`); both are the same `<dialog>` with different CSS.
- The dialog content (diff summary, file paths) is rendered with `textContent` (docs/03).
