# Example 02: an ADR with real consequences, and a fitness function for the log

**Goal:** show the standard for a new ADR in `docs/decisions.md`, plus a check that keeps the log well-formed ([docs/03](../../docs/03-adr-practice.md)).

**Files:**
- `ADR-004-draft.md`: *Data records are JSON Schema 2020-12, validated by precompiled Ajv validators.* Status "Proposed"; three options compared; what gets easier and harder; risks with **[verify]**; follow-ups named per agent; a one-month review.
- `check-adrs.mjs`: checks headings `## ADR-NNN: title (YYYY-MM-DD)`, a `**Decision:**` and a `**Consequences**` section, and unique, consecutive numbers.
- `check-adrs.test.mjs`.

**Why it's good:** one decision per ADR; options with for and against; consequences that name the reviewed-session rule for `data/schemas/**` (an agent can't loosen a schema through Approve); and it is not binding until the lead copies it into the log.

**Run:** `npm test`; `npm run check` validates the real `docs/decisions.md`.

**Verified** (orchestrator, 2026-12-12): tests gave `# pass 2`, `# fail 0`. `npm run check` printed `ok ../../../../docs/decisions.md`.
