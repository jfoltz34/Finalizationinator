# Example 03: standard export document-pack checklist, one destination (Indonesia)

**Goal:** the standard pack (docs/01 §1) plus dosage-form and destination items for a bovine-gelatin gummy going to Indonesia, as data, rendered to a QA checklist with every unverified item stamped.

## Files
| File | What |
|------|------|
| `id-document-pack.json` | 12 items in three groups: standard pack, dosage form (bovine gelatin), destination (Indonesia). Each has issuer, status (`have` / `missing` / `needs-verification`), evidence, `source`, `last_verified`, `confidence`. |
| `render.mjs` | Renders the pack to Markdown tables. Stamps **NEEDS VERIFICATION** on anything not `verified`, prints the not-legal-advice disclaimer and the open-item count, escapes `|`. |
| `render.test.mjs` | `node:test`: every row stamped, every item has a source, disclaimer + "Open items: 8 of 12" printed, halal certificate present, pipe escaping. |
| `checklist.md` | Rendered output. |

## Why it's good
- Same shape the `document-generation` skill asks for: requirement → status → evidence → source + last-verified date. No internal notes in the output.
- Nothing is presented as verified: none of the Indonesian sources (BPOM, BPJPH, HCCH status table) could be loaded on 2026-12-12. They are listed in the folder README "Gaps".
- The authentication step (apostille vs consular legalization) is its own item with status `needs-verification`, rather than a guess.

## Verified
`node --test` → `# pass 5  # fail 0`. `node render.mjs id-document-pack.json > checklist.md` produced the included file.

Research, not legal advice.
