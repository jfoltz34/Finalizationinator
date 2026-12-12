Source: https://ajv.js.org/json-schema.html (docs/json-schema.md in github.com/ajv-validator/ajv), https://ajv.js.org/strict-mode.html, https://ajv.js.org/guide/formats.html, https://ajv.js.org/options.html, https://github.com/ajv-validator/ajv#readme
Read on: 2026-12-12 (from the ajv-validator/ajv repository's docs folder; ajv.js.org itself was not reachable)

# Ajv and JSON Schema draft 2020-12 for our data model

## What the docs say
- Ajv "Supports JSON Schema draft-04/06/07/2019-09/2020-12".
- **draft-2020-12 needs its own class:** `import Ajv2020 from "ajv/dist/2020"`. "You cannot use draft-2020-12 and previous JSON Schema versions in the same Ajv instance." In 2020-12, `items` takes over part of what `items` and `additionalItems` did before.
- Keywords added in 2019-09 that we use: `unevaluatedProperties` (closes an object even across `allOf`/`anyOf`/`if`), `dependentRequired` (if `foo` is present then `bar` and `baz` are required), `dependentSchemas`. `dependencies` is deprecated.
- **Formats are not built in** "from version 7". Add them with the `ajv-formats` plugin: `addFormats(ajv)`. Custom formats use `ajv.addFormat(name, regex | {type, validate})`.
- **Strict mode** (on by default) "intends to prevent any unexpected behaviours or silently ignored mistakes in user schemas". It doesn't change validation results, but it rejects schemas that have:
  - unknown keywords (a typo such as `requried` would otherwise be ignored silently);
  - `if/then/else` or `additionalItems` that would be ignored;
  - unknown formats;
  - ignored defaults.
- `strictRequired` (off by default) checks that every `required` property is defined in `properties`. `strictTypes` (default `"log"`) bans union types except with `"null"`, unless `allowUnionTypes` is set.
- `allErrors` defaults to `false`: validation "return[s] after the first error". `allErrors: true` collects every error.

## How we apply it
- One `Ajv2020({ strict: true })` instance per bundle. Every schema sets `"$schema": "https://json-schema.org/draft/2020-12/schema"` and a stable `$id`.
- Objects that come from a model or a user are **closed**: `additionalProperties: false`, or `unevaluatedProperties: false` when composed. This applies to proposals and rule-pack requirements.
- Conditional rules use `if/then`. Example: a proposal change with `action: "update"` must carry `beforeSha` (so a stale edit is caught), and `delete` may not carry `content`. Rule packs simply require `source` and `last_verified` on every requirement.
- `allErrors: true` only in tests and CLI tooling (see doc 02 for why not in Functions).
- Worked example: [examples/01](../examples/01-json-schema-rule-pack-proposal/).
