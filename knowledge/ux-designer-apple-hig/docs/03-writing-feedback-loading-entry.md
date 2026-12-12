# 03. Writing, errors, empty states, loading and data entry

Source: https://developer.apple.com/design/human-interface-guidelines/writing
Source: https://developer.apple.com/design/human-interface-guidelines/loading
Source: https://developer.apple.com/design/human-interface-guidelines/entering-data
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/{writing,loading,entering-data}.json
Read on: 2026-12-12

## Writing
- Decide a voice and a **term list**, then use it everywhere (our glossary: `docs/design/glossary.md`: "document pack", "rule pack", "destination", "dosage form"). Tone follows context: serious and direct for errors and production changes.
- Be clear: drop unneeded words; "read it out loud".
- **Action-oriented labels**: verbs on buttons and links; prefer "Send" to "Let's do it!". Links never say "Click here"; use descriptive text (important for screen readers). On touch devices say **tap**, not click.
- Multi-step flows: use "Get Started", then one consistent step label ("Continue" or "Next"), and "Done" at the end. We pick **Continue** and **Export pack** (final), **Done** only for sheets that complete a task.
- Capitalisation: choose one style per element type and keep it. Our rule (repo skill `ux-microcopy`): sentence case everywhere.
- Avoid possessives ("Your packs") and **never "we"** ("We're having trouble loading" is unclear; use "Unable to load content" style).
- **Empty states**: give clear next steps and a button or link; keep them useful, since they are temporary.
- **Errors**: put them next to the problem, no blame, say how to fix. "Choose a password with at least 8 characters" beats "That password is too short". No "oops!" or "uh-oh". Show hints in fields (example value) and correct rather than scold: "Use only letters" beats "Don't use numbers".
- Match delivery to urgency: alert for blocking, inline text for status.

## Loading
- **Show something as soon as possible**; placeholders replaced as content arrives; let people do other things while loading.
- If loading is long, show progress; **determinate** when you know the duration, indeterminate otherwise.
- For us: show the cached rule pack immediately with its "last verified" date, refresh in the background, and label failures near the data ("openFDA didn't respond. Showing data from 10 Dec.").

## Entering data
- Don't ask for what you can know; **offer choices instead of typing** (pickers, menus). Product and destination pickers, not free text.
- Be clear about required data; **make Continue unavailable until required data exists**.
- **Validate as people type/enter**, not at the end.
- Never prefill a password field; use a secure field for secrets. Allow paste (repo skill `accessibility-wcag` 3.3.8).
- Support all input methods, including paste and drag and drop.

## Decisions
| Decision | Basis |
|---|---|
| Sentence case, verbs on buttons, "tap" not "click", no "we", no "oops" | Writing |
| Every list/tab has an empty state with one next action | Writing: empty states; Tab bars: explain empty sections |
| Errors inline next to the failing item, with cached fallback and a Retry | Writing: errors; Loading |
| Destination step uses a picker/list with search, never free text | Entering data |
