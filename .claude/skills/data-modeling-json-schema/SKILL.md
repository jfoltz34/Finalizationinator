---
name: data-modeling-json-schema
description: Model the app's data (rule packs, products, document packs, proposals, jobs) and validate it with JSON Schema. Use when adding fields, creating schemas or validating data files.
---
# Data modelling and JSON Schema

Core records (see [01 §6](../../../docs/01-regulations-supplement-export.md), [06 §4](../../../docs/06-agent-console.md)):
- **Rule pack** `data/rules/<cc>.json`: `country`, `regulators[]`, `last_verified`, `verified_by`, `requirements[]` {`id`, `applies_to[]` (gummy|capsule|softgel|tablet|powder), `text`, `documents[]`, `source` (URL), `confidence` (verified|needs-verification)}.
- **Product**: name, dosage form, ingredients (name, amount, unit, source, animal origin?, E/INS number), claims, HS-6.
- **Document pack**: product × country → required documents with status and evidence links.
- **Proposal**, **Job**: as in docs 06 and 08.

Rules:
- Schemas in `data/schemas/*.schema.json` (draft 2020-12). Validate with Ajv in CI **and** in the approve function.
- `additionalProperties: false` on records agents write. IDs are stable kebab-case strings.
- Dates are ISO 8601. Every regulatory fact carries `source` + `last_verified`.
- Version breaking changes (`schemaVersion`) and migrate files in the same commit.
