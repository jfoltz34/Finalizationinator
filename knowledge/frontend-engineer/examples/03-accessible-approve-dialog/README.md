# Example 3: accessible Approve dialog with `<dialog>.showModal()`

**Goal.** The Approve confirmation (ADR-001: Approve commits straight to `main`): focus moves in, Escape cancels, focus returns to the trigger, the page behind is inert.

**Files:** `index.html`, `approve.js`, `approve.css`, `test.mjs`.

**Why it is good**
- `showModal()` gives inert background, top layer, Esc handling and implicit `aria-modal` (docs/02).
- `autofocus` is on **Cancel**, the safe choice, because Approve publishes to production. MDN says to autofocus the element the user is expected to use first, or the close button when nothing else fits (docs/02).
- `<form method="dialog">` + button `value` makes `returnValue` say which button closed it; Esc leaves it as `""`, which the code treats as "no change".
- Dialog is named with `aria-labelledby` and described with `aria-describedby`; buttons are 44 px high (docs/05); focus ring uses `:focus-visible`.
- `close` fires asynchronously, so tests wait for the status text.

Verified: `cd knowledge/frontend-engineer/examples/03-accessible-approve-dialog && node test.mjs` printed `focus order while open: Approve and publish > BODY > Cancel`, the dialog's accessibility snapshot (`dialog "Approve this change?"`, heading, description, two buttons) and `dialog checks passed`. Asserted: `:modal` matches; initial focus is Cancel; Tab never reaches the page behind (after the last control focus passes to browser UI, shown as `BODY` in headless, then wraps); Escape closes, focus is back on the trigger and the status says "No changes were made."; Cancel click returns focus; Tab to Approve + Enter yields "Approved. Publishing to production." and focus on the trigger. Chromium restores focus itself: deleting the `trigger.focus()` fallback in `approve.js` still passed, so the fallback is belt and braces only (other engines not tested [verify]).
