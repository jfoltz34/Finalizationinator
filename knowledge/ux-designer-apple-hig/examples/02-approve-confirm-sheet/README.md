# Example 2: Approve-and-deploy confirmation sheet (ADR-001)

**Goal:** the last gate before a proposal is committed straight to `main` and deployed to production (ADR-001; no PR, no preview). Spec plus a working `<dialog>` prototype whose keyboard, focus and Escape behaviour is tested in Chromium.

**Files:** `prototype.html` (add `?redflag` for the second-confirmation variant), `approve-sheet.test.cjs` (Playwright), this README.

## Where it sits
1. **Review screen** (pushed, full screen, HIG Sheets: prolonged tasks are not sheets): file list with path, action, "allowed path" badge, per-file diff, rationale, base commit. Buttons: "Approve change" (accent) and "Reject change" (red text style; rejecting discards, the HIG destructive role fits here).
2. **Confirm sheet** (this example), opened by "Approve change". Two stages satisfy the repo rule "never one-tap" and the HIG Assistive Access advice to confirm twice for hard-to-recover actions.
3. **Progress and result** on the review screen, in a `role="status"` line (HIG Feedback: confirm significant tasks; status is passive).

## Sheet content (exact copy)
| Element | Text |
|---|---|
| Title (`h2`, names the dialog) | Deploy 3 files to production? |
| Message | This commits 3 files to main in jfoltz34/Finalizationinator. The live app updates in a few minutes. If something goes wrong, roll back the deploy in Netlify. |
| Button, consequence | Approve and deploy |
| Button, safe | Cancel |
| Red-flag block (only when the scan found something) | **Flagged content.** The scan found a call to an outside address in data/rules/jp.json, line 42. Checkbox: I checked the flagged line |
| After confirm | Committing 3 files to main. then: Committed to main. The live app updates in a few minutes. |
| Rejected | Change rejected. Nothing was committed. |
| Stale or blocked by the server (copy for the engineer to wire) | "This proposal is out of date. main changed after the agent wrote it. Ask the agent to propose it again." / "Approve was refused. A file is outside the allowed paths. Nothing was committed." / "Couldn't reach GitHub. Nothing was committed. Try again." |

`N`, repo and branch are filled from the proposal, never hard-coded. The three facts the repo skill `ux-microcopy` requires are present: what (N files), where (`main` in the repo), effect (live app updates).
**[verify]** "a few minutes" and the Netlify rollback sentence must match real deploy times and the runbook (`docs/decisions.md` ADR-001 consequences); confirm with `netlify-engineer`.

## Focus and keyboard behaviour (tested)
| Moment | Behaviour | Why |
|---|---|---|
| Open | `showModal()`; initial focus on **Cancel** via `autofocus`; background inert | MDN: autofocus the safest useful control; HIG Alerts: don't make the risky button the default so people read |
| Return/Enter on open | Activates Cancel, so nothing is approved | HIG Buttons: no primary role on a risky action |
| Tab / Shift+Tab | Stays on sheet controls (may hand off to browser UI, never to page content) | MDN: modal makes the rest inert |
| Escape, platform back, Cancel | All map to cancel; nothing is committed; focus returns to the "Approve change" button | MDN cancel event: may be non-cancelable, so cancel must be harmless |
| Backdrop tap | Does nothing (`closedby="closerequest"`) | A stray tap must not dismiss a consequential sheet; HIG expects swipe-down to dismiss, which is a **gap** here: no swipe handler, Cancel is the visible alternative |
| Approve | `form method="dialog"` returns `approve`; handler runs once on `close` | MDN returnValue |
| Red-flag | "Approve and deploy" is `disabled` until the checkbox is ticked; reopening resets it | HIG Entering data: required input before proceeding; repo doc 07 second confirmation |
| VoiceOver | Announced as a dialog with the title as its name and the message as its description; the button order is Approve and deploy, then Cancel, matching action-sheet stack order (consequence on top, Cancel at the bottom) | HIG Action sheets, Alerts |

Layout: bottom-anchored card with 12 px side margins, safe-area bottom margin, buttons full width and 44 px or taller, 12 px apart (HIG Accessibility spacing). Slide-up animation is dropped under `prefers-reduced-motion` (HIG Accessibility: replace motion with a fade or nothing).

## Judgement calls to confirm with the lead
1. Approve is accent-coloured, not red: it is a high-stakes action, not data destruction. Red is kept for Reject. HIG Alerts say destructive style marks actions people did not deliberately choose; deploy is deliberate.
2. No hold-to-confirm or typed phrase: HIG says avoid custom gestures; two stages plus a safe default focus is the chosen friction. Add a typed repo name only if the lead wants more.

## Verified
`cd knowledge/ux-designer-apple-hig/examples/02-approve-confirm-sheet && node approve-sheet.test.cjs` with the preinstalled Playwright and Chromium: **10 checks passed** (keyboard open and initial focus; Return does not approve; Tab/Shift+Tab never reach page content; Escape cancels and returns focus; backdrop tap does not dismiss; Cancel; approve fires exactly once and updates a `role=status` line; red-flag gating and reset; 44 px targets; reduced motion). Not tested: real iOS Safari/VoiceOver (needs a device), Safari's focus-return behaviour, swipe-to-dismiss.
