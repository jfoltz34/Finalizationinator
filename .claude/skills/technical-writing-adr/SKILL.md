---
name: technical-writing-adr
description: Write decision records, docs and hand-off notes. Use when recording a decision, documenting your area in docs/, or writing anything another agent or the lead will rely on.
---
# Technical writing and decision records

- Docs live in `docs/`, one topic per file, indexed in `docs/README.md`. Decisions go in `docs/decisions.md` as `ADR-NNN: title (date)` → Decision → Consequences.
- Lead with the answer; then the detail. Short sentences, plain words, tables for comparisons.
- Mark facts you couldn't confirm against an official source as **[verify]**, and link the source you used.
- Use repo-relative paths and exact names (endpoints, env vars, file names) so others can act without asking.
- Never include secrets, tokens or personal data.
- When you change behaviour, update the doc in the same change.
