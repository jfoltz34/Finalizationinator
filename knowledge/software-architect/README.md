# Knowledge: software-architect (Arden)

Notes from official documentation, plus worked examples that were run. Read all of it before answering; prefer it over memory. For Netlify facts, also read `knowledge/netlify-engineer/`. For Blobs consistency and locks, read `.claude/skills/netlify-blobs/SKILL.md`.

## Docs
| File | Summary | Source |
|------|---------|--------|
| [01-ajv-json-schema-2020-12.md](docs/01-ajv-json-schema-2020-12.md) | Ajv2020 class, 2020-12 keywords, formats plugin, strict mode, allErrors | ajv.js.org (ajv-validator/ajv docs) |
| [02-ajv-security-and-serverless.md](docs/02-ajv-security-and-serverless.md) | Trusted schemas only, ReDoS, no allErrors in prod, compile once, standalone code for cold starts and CSP | ajv.js.org security, standalone, managing-schemas, environments |
| [03-adr-practice.md](docs/03-adr-practice.md) | ADR definitions, Nygard template, good-ADR rules, fitness functions | joelparkerhenderson/architecture-decision-record |
| [04-fetch-timeouts-and-http-status.md](docs/04-fetch-timeouts-and-http-status.md) | fetch error handling, `AbortSignal.timeout`, 409/422/423/429/503, Retry-After | MDN (mdn/content) |

## Examples (all run, Node 22.23.5)
| Example | What it shows | Result |
|---------|---------------|--------|
| [01-json-schema-rule-pack-proposal](examples/01-json-schema-rule-pack-proposal/) | Rule-pack and proposal schemas; standalone validators | 9/9 pass |
| [02-adr-with-consequences](examples/02-adr-with-consequences/) | Draft ADR-004 and an ADR-log fitness function | 2/2 pass; real log OK |
| [03-step-endpoint-contract](examples/03-step-endpoint-contract/) | Full contract for the job step endpoint (lock, then re-load and re-check; owner-only lock release) | 11/11 pass (2026-12-12) |

## Gaps
- docs.netlify.com was unreachable. The `@netlify/blobs` GitHub README only points to the docs site. Blobs facts come from the published package (see netlify-engineer's knowledge) **[verify]**.
- ADR-004 is a draft. It is not in `docs/decisions.md` until the lead accepts it.

*Examples were written by the software-architect agent before it stopped at its usage limit. The orchestrator wrote docs 01–04 from the sources the agent had saved, wrote the READMEs, and re-ran every test.*
