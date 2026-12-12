## ADR-004: Data records are JSON Schema 2020-12, validated by precompiled Ajv validators (2026-12-12)
**Status:** Proposed by `software-architect`, waiting for the project lead. Not binding until it is copied into `docs/decisions.md`.

**Context:** Agents write rule packs and proposals that ship to production on Approve ([ADR-001](decisions.md)). A malformed rule pack, or a proposal with a traversal path, must be caught by code, not by a prompt. The schemas must run in three places: CI, the approve function, and the browser (to show errors before a user asks for Approve). Ajv supports draft 2020-12 through a separate class (`ajv/dist/2020`) and can emit standalone validator code at build time. Runtime compilation in the browser needs CSP `'unsafe-eval'`, which our CSP does not allow ([07](07-agent-console-security.md)).

Options considered:

| Option | For | Against |
|---|---|---|
| A. Ajv runtime compile everywhere | One code path | Browser needs `'unsafe-eval'`; compile cost on every cold start |
| B. Ajv standalone code built at deploy, runtime Ajv in CI | No `'unsafe-eval'`; no compile at cold start; same schemas everywhere | A build step; generated code must be rebuilt when a schema changes |
| C. Hand-written TypeScript checks | No dependency | Drifts from the documented schema; no shared contract |

**Decision:** Option B.
- Schemas live in `data/schemas/*.schema.json`, `"$schema": "https://json-schema.org/draft/2020-12/schema"`, `additionalProperties: false` on every record an agent writes.
- Validate with Ajv 8 (`Ajv2020`, `strict: true`, never `allErrors: true` in production) plus `ajv-formats` limited to the formats we use (`date`, `date-time`, `uri`). Every string with `pattern` or `format` also has `maxLength`.
- A build script emits precompiled validators (ESM) that the functions and the browser import. CI validates every `data/rules/*.json` against the schema with runtime Ajv and checks that the generated validators are current.
- Rules JSON Schema cannot express (unique requirement ids, path allow-list and deny-list, total size, freshness against `main`) are code checks that run right after the schema check, at proposal time and again at approve time.

**Consequences**
- Easier: one contract for agents, CI, approve and UI; CSP stays free of `'unsafe-eval'`; approve rejects bad data before any GitHub call.
- Harder: changing a schema needs a reviewed session: `data/schemas/**` is not on the Console allow-list (only `data/rules/**` is) and the build script sits under `scripts/**` on the deny-list ([07 §4](07-agent-console-security.md)), so an agent cannot loosen a schema through Approve. A breaking change bumps `schemaVersion` and migrates the data files in the same commit.
- Risk: `ajv-formats` regexes may be ReDoS-prone on untrusted input (Ajv security docs); `maxLength` on every formatted string is the mitigation. The generated code still `require()`s Ajv runtime helpers, so it must be bundled (Netlify's function bundler **[verify]**, and the front-end build) or shimmed.
- Follow-ups: `netlify-engineer` confirms the function bundler resolves the generated module and `included_files` is not needed; `qa-engineer` adds the CI step; `security-expert` reviews the `repoPath` pattern and the approve-time order of checks.
- Review this ADR one month after the first schema ships (compare with what happened).
