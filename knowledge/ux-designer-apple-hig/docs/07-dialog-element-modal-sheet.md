# 07. The `<dialog>` element as our modal sheet

Source: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog
Source: https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal
Source: https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/cancel_event
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/html/reference/elements/dialog/index.md (and `.../web/api/htmldialogelement/showmodal/index.md`, `.../cancel_event/index.md`)
Read on: 2026-12-12

## What `showModal()` gives us
- Displays in the **top layer** with a `::backdrop`; everything outside the dialog is **inert** (as if `inert`), so focus and clicks cannot reach the page behind it.
- Exposed as `role=dialog` with implicit `aria-modal="true"`. Opened with `show()` or the `open` attribute it is **non-modal** and not inert. Always use `showModal()`.
- **Escape** closes a modal dialog by default; with several open, only the last closes.
- Focus: goes to the **first focusable element** unless `autofocus` is placed on the element you want. MDN: put `autofocus` on what the user should act on first; "if no other element involves more immediate interaction", on the close button. **Do not put `tabindex` on the `<dialog>`.**
- Closing by form: `<form method="dialog">` closes the dialog and sets `returnValue` to the submitting button's `value`. We use this to read which button was chosen.
- Always provide an **explicit** close/cancel button.

## `closedby` and the `cancel` event
- `closedby="any"` (backdrop click, platform close request, button), `closerequest` (platform close request or button), `none` (button only). Default for `showModal()` is `closerequest`. For Approve we set `closedby="closerequest"` explicitly: **no light dismiss** on backdrop tap, so a stray tap beside the sheet cannot dismiss or confirm it.
- The `cancel` event fires on a close request: **Esc** on desktop, `requestClose()`, or the **back button on mobile platforms**. It is cancelable for `requestClose()`; for platform requests it is "only cancelable when allowed by user activation", and a repeated request without new activation may fire a **non-cancelable** `cancel` and close anyway.
- Consequence: **never design a dialog that must refuse to close.** Escape and the platform back action must be safe: in our Approve sheet they mean Cancel, which commits nothing. A dialog that tries to block Escape during an in-flight request is unreliable; instead the sheet closes on confirm and progress is shown on the page.

## Focus return
- When a modal closes, the browser returns focus to the previously focused element in current Chromium; MDN's text does not state this for all browsers, so the prototype restores focus explicitly **[verify across Safari versions on device]**.

## HIG mapping
| HIG sheet rule | `<dialog>` behaviour |
|---|---|
| Modal sheet blocks the parent | `showModal()` inert + backdrop |
| Cancel leading, one action trailing | DOM order: Cancel first on wide screens; on narrow screens stack with consequence button first, Cancel last (action-sheet order) |
| Swipe down dismisses | Not native on the web. Add a visible Cancel; optional swipe-down handler must call the same Cancel path (never the only way). Not built in the prototype. |
| Back button not for dismissing | Mobile "back" is a close request, which we map to Cancel |
