# Knowledge: api-integration-expert (Piper)

Reference notes from official API documentation, plus worked examples that were run. Read all of it before answering; prefer it over memory.

## Docs
| File | Summary | Source |
|------|---------|--------|
| [01-openfda-query-syntax.md](docs/01-openfda-query-syntax.md) | search/count/limit/skip, AND/OR, ranges, wildcards, missing values | open.fda.gov (FDA/open.fda.gov repo) |
| [02-openfda-auth-paging-responses.md](docs/02-openfda-auth-paging-responses.md) | `api_key`, 240/min and 1,000/day (no key) vs 120,000/day (key), paging, `meta` and `results` | open.fda.gov |
| [03-openfda-food-enforcement.md](docs/03-openfda-food-enforcement.md) | Food recalls endpoint and searchable fields | open.fda.gov |
| [04-openfda-food-event-caers.md](docs/04-openfda-food-event-caers.md) | Food adverse events (CAERS) endpoint and fields | open.fda.gov |
| [05-ecfr-api.md](docs/05-ecfr-api.md) | eCFR Admin, Search, Versioner endpoints; gzip requirement | ecfr.gov API docs (read 2026-12-11) |
| [06-usitc-dataweb-api.md](docs/06-usitc-dataweb-api.md) | Token (6-month expiry), saved queries, `runReport`, response parsing, 503/404 | usitc.gov DataWeb API guide (read 2026-12-11) |

## Examples (all run, Node 22.23.5)
| Example | What it shows | Result |
|---------|---------------|--------|
| [01-resilient-upstream-client](examples/01-resilient-upstream-client/) | Timeout, retry with Retry-After, cache with source | 8/8 pass |
| [02-openfda-query-builder](examples/02-openfda-query-builder/) | openFDA URLs, limits, 404 = empty | 6/6 pass |
| [03-ecfr-url-and-xml](examples/03-ecfr-url-and-xml/) | eCFR URLs, gzip, XML heading | 4/4 pass |

## Sources read
- 2026-12-12, openFDA site source (`FDA/open.fda.gov` repo, commit 824439f): `src/pages/apis/` (query-parameters, advanced-syntax, dates-and-ranges, query-syntax, missing-values, wildcard-search, authentication, paging, anatomy-of-a-response, food/enforcement, food/event) and `src/constants/fields/{foodenforcement,foodevent}.yaml`.
- 2026-12-11, read by the lead session: the eCFR API documentation page and the USITC DataWeb API user guide.

## Gaps
- **HTS REST API** (`hts.usitc.gov/reststop/...`): no official documentation page could be read. The endpoints in `docs/02-data-apis.md` are from memory **[verify]**. No HTS note is written here.
- eCFR `v1.json` (parameter names, search filters) not read **[verify]**.
- DataWeb Swagger not read; export-flow field values **[verify]**.
- The live APIs (api.fda.gov, ecfr.gov, usitc.gov) are not reachable from the sandbox, so examples use mocks and recorded-shape fixtures; run one live request per API before shipping.

*This folder was started by the api-integration-expert agent, which stopped at its usage limit. The orchestrator wrote docs 05–06 (from its own reads of the official pages), the READMEs, and re-ran every test.*
