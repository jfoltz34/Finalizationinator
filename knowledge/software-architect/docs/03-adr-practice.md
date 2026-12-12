Source: https://github.com/joelparkerhenderson/architecture-decision-record (README, v3.2.0, updated 2025-05-29) and its Nygard template (locales/en-001/templates/decision-record-template-by-michael-nygard), which cites Michael Nygard, "Documenting architecture decisions" (2011)
Read on: 2026-12-12

# Writing architecture decision records

## Definitions (README)
- **ADR**: "a document that captures an important architecture decision made along with its context and consequences".
- **AD**: "a software design choice that addresses a significant requirement".
- **ADL**: the log of all ADRs. Ours is `docs/decisions.md`.
- **ASR**: "a requirement that has a measurable effect on a software system's architecture". Examples: the Netlify Free plan's time limits; "agents propose, humans approve".

## Nygard template (the one we use)
`# Title` · `## Status` (proposed, accepted, rejected, deprecated, superseded…) · `## Context` ("What is the issue … motivating this decision") · `## Decision` · `## Consequences` ("What becomes easier or more difficult to do because of this change?").

## What makes a good ADR (README, "Suggestions for writing good ADRs")
- **Rationale**: the reasons, pros and cons of the options, cost/benefit.
- **Specific**: "Each ADR should be about one AD, not multiple ADs."
- **Timestamps**: date anything that can change (costs, plan limits).
- **Immutable**: "Don't alter existing information in an ADR. Instead, amend the ADR by adding new information, or supersede the ADR by creating a new ADR."
- Context: the organization's situation and priorities, and the team's skills.
- Consequences: the effects and follow-ups, *including the further ADRs this one triggers*, and an after-action review ("review each ADR one month later").
- File names: present-tense imperative, lowercase with dashes (`choose-database.md`). Our single `docs/decisions.md` log uses `ADR-00n` headings instead. Keep both IDs and titles stable.

## Fitness functions (README, "Fitness functions for decisions as code")
"A decision record documents the decision, while a fitness function assures the decision." They "pass or fail", run "on every commit and build". Ours (planned; only the ADR-template check exists so far):
| ADR | Fitness function |
|---|---|
| ADR-001 straight to `main` | Approve commit test: one fast-forward commit, `force:false`, 422 on a moved ref |
| ADR-002 Free plan | No `-background` function files; step-handler test keeps one step under the time budget |
| ADR-003 fine-grained PAT | Token-scope check script; secret scan of the bundle |
Example [02](../examples/02-adr-with-consequences/) has a draft ADR-004 and `check-adrs.mjs`, which enforces the template.
