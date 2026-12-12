Source: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions ; https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/log_role
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/accessibility/aria/guides/live_regions/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/accessibility/aria/reference/roles/log_role/index.md
Read on: 2026-12-12

# ARIA live regions for the chat log and job status

## Facts
- `aria-live` values: `off`, `polite`, `assertive`. `polite` (the normal choice) speaks changes when the user is idle; `assertive` interrupts and should be rare. `aria-live="off"` does **not** mean "silent"; it means announce only when focus is in the region.
- Screen readers announce **dynamic changes**. Put the live region in the **initial markup**, empty, then update it. If you create it with JS, defer the content update to a later task (e.g. `setTimeout`).
- **`role="log"`**: chat/message history; new items appended at the end in meaningful order. Implicit `aria-live="polite"`, implicit `aria-atomic="false"` (only the additions are read). **A log must have an accessible name** (`aria-labelledby` or `aria-label`). The live-regions guide suggests adding a redundant `aria-live="polite"` for compatibility.
- **`role="status"`**: status area (e.g. job progress). Same advice: redundant `aria-live="polite"`.
- `role="alert"`: assertive; announced even when injected; do **not** also add `aria-live` (double speaking on iOS VoiceOver, per the guide).
- `aria-atomic="true"` re-reads the whole region on every change (use for "Step 3 of 8: ..." status text so a changed number is read in context). `aria-relevant` defaults to `additions text`.

## For this project
- Chat: `<div role="log" aria-label="Agent reply">`; append one child per **finished sentence**; show the partial sentence in a separate `aria-hidden` element updated on animation frames. Per-token updates would chatter or be dropped by screen readers. Example 1.
- Job progress: `<p role="status" aria-atomic="true">` with full text ("Checking 3 of 8 rules"), update at step boundaries, not every poll.
- Errors that block the user: `role="alert"` once, no `aria-live` attribute.
- Streaming state: do not mark the log `aria-busy`; **not covered by the pages I read [verify]**.
- Test with VoiceOver (iOS) and TalkBack, not just automation: announcement behaviour varies by browser and AT combination (the guide says so).
