# Validating rule packs with Ajv (draft 2020-12)

Source: https://ajv.js.org/guide/getting-started.html · https://ajv.js.org/guide/schema-language.html · https://github.com/ajv-validator/ajv-formats
Read from: https://raw.githubusercontent.com/ajv-validator/ajv/master/docs/guide/getting-started.md, `.../docs/guide/schema-language.md`, https://raw.githubusercontent.com/ajv-validator/ajv-formats/master/README.md
Read on: 2026-12-12 (tested with ajv 8.20.0, ajv-formats 3.0.1, Node 22)

- Install `ajv` (v8). For 2019-09/2020-12 schemas use the separate export: the docs show `import Ajv2019 from "ajv/dist/2019"`. For 2020-12 the matching export is `ajv/dist/2020` (`import Ajv2020 from 'ajv/dist/2020.js'` in ESM; confirmed by running it, see example 01).
- `ajv.compile(schema)` returns a `validate` function. After a failed call, `validate.errors` holds `{instancePath, message, …}`. Pass `{allErrors: true}` to collect every error, not just the first. That suits a proposal review screen.
- **Formats need `ajv-formats`.** `addFormats(ajv)` adds `date` (RFC 3339 full-date), `date-time`, `uri`, `uri-reference`, `email`, … Without it, `compile` throws `unknown format "date" ignored in schema` (tested). With `validateFormats: false`, `"12/12/2026"` passes as a date (tested). Example 01 shows `last_verified: "12/12/2026"` rejected once formats are added.
- `ajv-formats` also adds `formatMinimum`/`formatMaximum` for `date`. We could use them to reject `last_verified` dates in the future.
- Use the same compiled schema in CI and in the Approve function (skill `data-modeling-json-schema`) so a proposed rule-pack edit can't land invalid.
