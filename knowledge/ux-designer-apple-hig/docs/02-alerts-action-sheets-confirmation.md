# 02. Alerts, action sheets and confirming a risky action

Source: https://developer.apple.com/design/human-interface-guidelines/alerts
Source: https://developer.apple.com/design/human-interface-guidelines/action-sheets
Source: https://developer.apple.com/design/human-interface-guidelines/buttons (Role section)
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/{alerts,action-sheets,buttons}.json
Read on: 2026-12-12

## Alert or action sheet?
- **Alert** = something unexpected happened or a change in the situation. Title, optional message, **up to three buttons**. Use sparingly; do not use only to inform; do not show at app start (show cached data plus a quiet label instead).
- **Action sheet** (iOS: confirmation dialog) = choices tied to an action the person **intentionally started**. "Use an action sheet, not an alert, to offer choices related to an intentional action." Keep titles to one line, message only if necessary, **Cancel at the bottom**, destructive choices at the **top**, avoid scrolling.
- Confirmation of a deliberate action with consequences therefore fits an action-sheet-style confirmation. Our spec uses a **bottom sheet** that is a native `<dialog>` (see note 07), with the buttons ordered like an action sheet's stack: consequence button first, Cancel last on small screens.

## Alert copy rules (reuse for our confirm sheet)
- Title says what is happening and why; never "Error". At most two lines. Complete-sentence title gets sentence case and end punctuation; fragment gets no end punctuation.
- Message only if it adds value; short; complete sentences.
- Do not explain the buttons. If you must refer to one, use its exact title.
- Button titles: one or two words, verbs related to the message ("Erase", "Convert"); **avoid "OK"** unless purely informational because it is ambiguous. "Always use Cancel" for cancelling.
- **Default button**: most likely choice goes on the trailing side of a row or the **top** of a stack; Cancel on leading or **bottom**.
- If you "want to encourage people to read an alert and not just automatically press Return", **make no button the default**.
- Include a **Cancel** whenever there is a destructive action.
- Destructive style is for a destructive action people did **not** deliberately choose; a deliberately chosen one (Empty Trash) is not styled destructive.
- Alerts that scroll at large text sizes are to be avoided: keep titles short.

## Button roles (HIG "Buttons")
- Primary role = default button, uses accent colour, responds to Return. **"Don't assign the primary role to a button that performs a destructive action"**, because people choose prominent buttons without reading.
- Destructive role = system red.
- Hit region at least **44x44 pt**; full-width buttons are preferred for primary actions; no more than two text buttons side by side.

## Feedback page rules that apply
Source: https://developer.apple.com/design/human-interface-guidelines/feedback (read on 2026-12-12 from the .json mirror)
- Match the interruption level to the importance: status passively, warnings about data loss interrupt.
- Warn when an action causes **unexpected and irreversible** loss; do not warn when loss is the expected result.
- Confirm completion only for significant tasks. A production deploy qualifies.
- When a command cannot be carried out, say why.
- Use more than one channel (colour, text, haptics) so feedback is perceivable by everyone.

## Decisions for the Approve confirmation (ADR-001: straight to `main`, production)
| Decision | Basis |
|---|---|
| Show a confirm sheet after the review screen; never one tap | Repo skill `interaction-design`; Feedback: interrupt for consequential actions |
| Cancel is the **initial focus**; Approve is not the default/Return target | Alerts: no default button to force reading; Buttons: no primary on risky action |
| Approve button label "Approve and deploy" (verb phrase, outcome) | Alerts: specific verbs, avoid OK |
| Approve button uses the **accent**, not red, but sits second in focus order and is separated from Cancel; red is reserved for "Reject change" and delete-type actions | Alerts: destructive style only for unintended destructive; Buttons: red = destructive. Deploy is not data destruction; the risk is a live-site change **[judgement; confirm with project lead]** |
| Red-flag findings (doc 07 of the repo) add a required checkbox before the button enables | Entering data: make Next available only after required input; repo `docs/07-agent-console-security.md` second confirmation |
| Escape, swipe-down and Cancel all cancel; light-dismiss on backdrop is off | Sheets: support swipe to dismiss; MDN `closedby` (note 07) |
