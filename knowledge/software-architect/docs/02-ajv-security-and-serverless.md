Source: https://ajv.js.org/security.html, https://ajv.js.org/standalone.html, https://ajv.js.org/guide/managing-schemas.html, https://ajv.js.org/guide/environments.html (docs/ in github.com/ajv-validator/ajv)
Read on: 2026-12-12

# Validating untrusted input in Netlify Functions with Ajv

## Security (docs/security.md)
- "Ajv treats JSON schemas as trusted as your application code." Our schemas are static files in the repo. **Never compile a schema that came from a model, a user or a proposal.** Untrusted schemas can overflow the stack, compile slowly or validate slowly.
- Even trusted schemas can be slow on hostile data:
  - `pattern` and `format` on large strings: add `maxLength`;
  - `patternProperties` with long names: add `propertyNames`;
  - `uniqueItems` on large arrays: add `maxItems`.
- "**Do NOT use allErrors in production.**" With it, validation keeps going after errors, so the limits above stop protecting you.
- ReDoS: "certain regular expressions can lead to the exponential evaluation time even with relatively short strings". Keep `pattern`s simple and anchored. The docs say to "assume all formats provided by ajv-formats as potentially unsafe" for untrusted data. RE2 can be plugged in via `code.regExp`.
- Ajv ships a meta-schema, `ajv/lib/refs/json-schema-secure.json`, that checks a schema follows these rules (it needs `strictTypes: false`).
- Circular objects aren't supported. `JSON.parse` output can't be circular, so parse request bodies with `JSON.parse` only.
- Ajv "doesn't replace other API security considerations": the path allow-list, size limits and auth are still needed.

## Compile once, or not at all (managing-schemas, environments, standalone)
- Ajv is built to compile once and validate many times. Compiling is the slow part, and passing a *different schema object* can trigger a recompile. So compile **at module scope**, never inside the request handler.
- For "short-lived environments" (that's us: Functions cold-start), the docs recommend **standalone validation code**: compile the schemas in a build step and ship the generated functions. The benefits listed:
  - "faster startup times";
  - "lower memory footprint/bundle size";
  - "compatible with strict content security policies" (no `new Function`, so no `unsafe-eval`, which also matters if the browser validates);
  - "almost no risk to compile schema more than once".
- Standalone code still imports Ajv's `runtime` helpers unless it is bundled (esbuild, which Netlify uses for Functions, inlines them). Needs `code.source: true`; `ajv-formats` sets `code.formats` itself.
- Keep `ajv` and `ajv-formats` on the same Ajv version, or standalone format checks fail an `instanceof` check. A clean `npm ci` avoids the mismatch.

## Our rules
1. Schemas in `schemas/` (repo, reviewed). Validators are generated at build time, or compiled at module scope as a fallback.
2. Every string in an untrusted payload has `maxLength`, every array has `maxItems`, and objects are closed.
3. In Functions, use `allErrors: false` and return a generic 400 with the first error path only (no echo of the input).
4. Example 01's `build-standalone.mjs` shows the build step; its test proves standalone and runtime validators give the same verdicts.
