# JSON Schema 2020-12 features used by rule packs

Source: https://json-schema.org/draft/2020-12 · https://json-schema.org/understanding-json-schema/reference/object · https://json-schema.org/understanding-json-schema/reference/string · https://json-schema.org/understanding-json-schema/reference/conditionals
Read on: 2026-12-12

## Rules that matter for `data/rules/<cc>.json`
- Declare `"$schema": "https://json-schema.org/draft/2020-12/schema"` (metaschema URI from the 2020-12 page).
- `required` lists names that must be present. A property set to `null` still counts as present: "a property with value `null` is not equivalent to the property not being present". So `"last_verified": null` passes `required` and must be allowed explicitly with `"type": ["string","null"]`. We use `null` to mean "never checked against the source".
- `additionalProperties: false` rejects unknown keys. Agents can't then add fields like `agent_comment`. Caveat: it "only recognizes properties declared in the same subschema", so it does not compose through `allOf`. Use `unevaluatedProperties` (2019-09+) if we ever split the schema.
- `pattern` is **not anchored**. Always write `^…$` (e.g. IDs `^[a-z]{2}(-[a-z0-9]+)+$`, sources `^https://`).
- `if` / `then`: "If `if` is valid, `then` must also be valid". When `then` is absent, it counts as `true`. Put `required: ["confidence"]` inside `if`, otherwise an object with no `confidence` matches `if` vacuously. We use it for: `confidence: "verified"` ⇒ `last_verified` is a date and `verified_by` is a non-empty string. This turns the human sign-off rule into a schema rule.
- `dependentRequired` is the simpler tool when presence alone triggers the rule. It is one-way ("dependencies are not bidirectional").
- 2020-12 splits `format` into **format-annotation** and **format-assertion** vocabularies. The page did not say which is the default. In practice the validator decides (see note 05).
