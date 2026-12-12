# Example 01: rule-pack requirement entries validated with Ajv

**Goal:** show what a good `requirements[]` entry looks like (EU E171 ban; Japan additive positive list) and a schema that **enforces the sign-off rule**: an entry can only be `confidence: "verified"` with a real `last_verified` date and a `verified_by` name.

## Files
| File | What |
|------|------|
| `requirement.schema.json` | Draft 2020-12 schema for one requirement. `additionalProperties: false`, anchored patterns, `https://` sources, `format: date`, `if/then` sign-off rule. |
| `eu-e171-capsule-shell.json` | EU: titanium dioxide (E171) not permitted, incl. capsule/softgel shells. `needs-verification`. |
| `jp-additive-positive-list.json` | Japan: additives must be on the designated/existing list. `needs-verification`. |
| `invalid/*.json` | Four entries the schema must reject: verified without date, verified without sign-off, non-https source + unknown dosage form, extra property + non-ISO date + bad id. |
| `validate.test.mjs` | `node:test` + Ajv 2020 + ajv-formats. Asserts valid entries pass and each invalid one fails at the expected path. |

## Why it's good
- `last_verified: null` is honest: nobody has checked the regulation text yet (EUR-Lex and MHLW were unreachable on 2026-12-12). `null` is allowed only while `confidence` is `needs-verification`. See [note 04](../../docs/04-json-schema-2020-12-for-rule-packs.md) on `null` vs absent and on `if/then`.
- Formats are actually checked (`ajv-formats`), so `"12/12/2026"` is rejected ([note 05](../../docs/05-ajv-validation.md)).
- `additionalProperties: false` stops an agent from smuggling fields like `agent_comment` into a rule pack.
- The regulatory **content** of both entries comes from `docs/01` (lead's research summary). It is marked **[verify]** and not re-confirmed: the source URLs are the ones the QA lead should open.

## Verified
`npm i && node --test` (Node 22.23.5, ajv 8.20.0, ajv-formats 3.0.1) → `# pass 6  # fail 0`. Rejection messages, e.g. `verified-without-date.json: /last_verified must be string | (root) must match "then" schema`.

Research, not legal advice. The QA lead signs off before any entry becomes `verified`.
