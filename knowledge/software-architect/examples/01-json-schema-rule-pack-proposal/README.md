# Example 01: JSON Schemas for a rule pack and a proposal

**Goal:** the two records agents write are rule packs (`data/rules/<country>.json`) and Console proposals. Both are checked by code at proposal time and again at approve time, never by a prompt.

**Files:** `schemas/rule-pack.schema.json`, `schemas/proposal.schema.json` (draft 2020-12), `samples/*.valid.json` and `*.invalid.json` (each invalid sample has several deliberate faults), `validate.mjs` (an `Ajv2020` factory with strict mode and ajv-formats), `build-standalone.mjs` (generates precompiled ESM validators into `dist/`), and `schemas.test.mjs`.

**Why it's good** ([docs/01](../../docs/01-ajv-json-schema-2020-12.md), [02](../../docs/02-ajv-security-and-serverless.md)):
- Closed objects; every `pattern` or `format` string has `maxLength`; arrays have `maxItems`.
- Every rule pack and every requirement must carry a source and `last_verified`. A requirement's status is `verified` or `needs-verification`.
- `if/then` per change action: `create` needs `content` and no `beforeSha`; `update` needs both; `delete` needs `beforeSha` and no `content`. A `committed` proposal must have a `commitSha`.
- Proposal paths are pattern-checked: no `..`, no leading `/`, and only `[A-Za-z0-9._/-]`. The allow-list itself is a code check, not schema.
- Strict mode catches schema typos. `allErrors` appears in tests only.
- Standalone validators give the same verdicts as runtime Ajv, so Functions and the browser don't compile at runtime and need no `unsafe-eval`.

**Run:** `npm install && npm test`

**Verified:** `# pass 9`, `# fail 0` (Node 22.23.5, ajv 8.20.0, ajv-formats 3.0.1; re-run by the orchestrator 2026-12-12).
