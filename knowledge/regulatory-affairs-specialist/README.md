# Knowledge folder: regulatory-affairs-specialist

Built 2026-12-12. **Regulatory research, not legal advice. The human QA lead verifies and signs off.**

**Headline:** no regulator website (FDA, FDACS, EU, EFSA, UK FSA, any Asian regulator) could be loaded from this session. The network blocks them (DNS/proxy refusal). So there are **no notes on foreign or US supplement law** in this folder. Those facts stay in `docs/01` as the lead's research summary, all **[verify]**. The notes below cover only what I could read from official sources: openFDA's own documentation (FDA's GitHub repo) and the JSON Schema / Ajv documentation used for rule packs.

## Docs
| File | Summary |
|------|---------|
| [docs/01-openfda-food-enforcement.md](docs/01-openfda-food-enforcement.md) | `/food/enforcement` (RES recalls): fields for QA screening, class I/II/III, frozen status, 2012 format change, query patterns. |
| [docs/02-openfda-food-event-hfcs.md](docs/02-openfda-food-event-hfcs.md) | `/food/event` is now described as **HFCS** (not CAERS). Industry code 54 = supplements, `role: Suspect`, MedDRA British spelling, no causation. |
| [docs/03-openfda-keys-limits-query-params.md](docs/03-openfda-keys-limits-query-params.md) | Key now stated as **required**; limits 240/min, 1,000/day (no key) vs 120,000/day (key); `limit` ≤ 1000, `skip` ≤ 25000. |
| [docs/04-json-schema-2020-12-for-rule-packs.md](docs/04-json-schema-2020-12-for-rule-packs.md) | `null` vs absent, unanchored `pattern`, `additionalProperties` caveat, `if/then` to enforce sign-off. |
| [docs/05-ajv-validation.md](docs/05-ajv-validation.md) | `ajv/dist/2020`, `allErrors`, `ajv-formats` (without it `format: date` throws or isn't checked). |

## Examples
| Folder | Summary | Verified |
|--------|---------|----------|
| [examples/01-rule-pack-requirement-ajv](examples/01-rule-pack-requirement-ajv/README.md) | EU E171 and Japan additive-list entries + a schema that forbids `verified` without date and sign-off. | `node --test`: 6 pass |
| [examples/02-gelatin-gummy-eu-indonesia](examples/02-gelatin-gummy-eu-indonesia/README.md) | Worked assessment: bovine-gelatin, TiO₂-free gummy → EU and Indonesia; 10 issues, documents, sources; all legal points [verify]. | Analysis (JSON parse only) |
| [examples/03-document-pack-indonesia](examples/03-document-pack-indonesia/README.md) | Standard pack + Indonesia items as data, rendered to a stamped QA checklist. | `node --test`: 5 pass |

## Sources read (2026-12-12)
| Source (canonical) | Read from |
|--------------------|-----------|
| https://open.fda.gov/apis/food/enforcement/ (+ searchable fields, examples, results), https://open.fda.gov/data/res/ | github.com/FDA/open.fda.gov @ `824439f` (2026-12-09) |
| https://open.fda.gov/apis/food/event/, https://open.fda.gov/data/hfcs/ | same repo |
| https://open.fda.gov/apis/authentication/, https://open.fda.gov/apis/query-parameters/ | same repo |
| https://json-schema.org/draft/2020-12, …/reference/object, …/reference/string, …/reference/conditionals | WebFetch, direct |
| https://ajv.js.org/guide/getting-started.html, …/schema-language.html; ajv-formats README | raw.githubusercontent.com/ajv-validator/* |

## Gaps (could not load; dependent facts stay [verify])
All failed with a DNS/proxy refusal: the host isn't allowed in this session's network settings. Allowing these hosts would let a later session write real notes.

| Topic | Canonical URL to check | Facts that stay [verify] |
|-------|------------------------|--------------------------|
| FDA dietary supplements | https://www.fda.gov/food/dietary-supplements | US framework summary in docs/01 §2 |
| FDA export certificates / CECATS | https://www.fda.gov/food/exporting-food-products-united-states/online-applications-export-certificates | CFS types, fees, CECATS process |
| FD&C Act 801(e) export guidance | https://www.fda.gov/regulatory-information/search-fda-guidance-documents (export guidance); statute at https://uscode.house.gov/ (21 U.S.C. 381(e)) | Conditions for export-only products |
| eCFR (21 CFR 1, 101, 111, 117, 190) | https://www.ecfr.gov/current/title-21 | All CFR citations in docs/01 §2 |
| FDACS certificate of free sale | https://www.fdacs.gov/ (search "certificate of free sale") | State CFS as an alternative to FDA |
| Florida apostille; Hague status table | https://dos.fl.gov/ · https://www.hcch.net/en/instruments/conventions/status-table/?cid=41 | Apostille vs legalization per country (ex. 03 item `cfs-authentication`) |
| EU food supplements | https://food.ec.europa.eu/food-safety/labelling-and-nutrition/food-supplements_en | Dir. 2002/46, national maxima, notification |
| EUR-Lex | https://eur-lex.europa.eu/eli/reg/2022/63/oj · /eli/reg/2008/1333/oj · /eli/dir/2002/46/oj · /eli/reg/2023/915/oj · /eli/reg/2021/630/oj | E171 ban, additive conditions, contaminant limits, gelatin/composite rules |
| EFSA | https://www.efsa.europa.eu/en/topics/topic/food-supplements | Safety opinions (E171 etc.) |
| UK FSA | https://www.food.gov.uk/business-guidance/food-supplements | GB vs NI rules |
| Japan CAA / MHLW | https://www.caa.go.jp/en/ · https://www.mhlw.go.jp/english/topics/importedfoods/ · additive list page | FFC GMP rules after 2024; additive positive list (ex. 01) |
| Korea MFDS | https://www.mfds.go.kr/eng/index.do | HFF Code, foreign facility registration |
| Singapore HSA | https://www.hsa.gov.sg/health-supplements | Limits, prohibited substances |
| Malaysia NPRA | https://www.npra.gov.my/ | MAL registration |
| India FSSAI | https://www.fssai.gov.in/ | Nutraceutical Regulations 2022 |
| Philippines FDA | https://www.fda.gov.ph/ | CPR, LTO, mandatory statement |
| Thai FDA | https://en.fda.moph.go.th/ | Registration, FDA number |
| Vietnam MoH / VFA | https://vfa.gov.vn/ | Current decree, GMP, legalization |
| Indonesia BPOM / BPJPH | https://www.pom.go.id/ · https://bpjph.halal.go.id/ | ML registration, halal deadline (ex. 02/03) |
| China SAMR / GACC | https://www.samr.gov.cn/ · http://english.customs.gov.cn/ | Blue hat / filing, Decree 248 |
| Taiwan TFDA, Hong Kong CFS | https://www.fda.gov.tw/ENG/ · https://www.cfs.gov.hk/english/ | Health food permit; HK claims |
| openFDA error semantics | https://open.fda.gov/apis/ (query syntax, paging) | "404 = no matches"; AND syntax; paging past skip 25000 |

## Differences from current team docs (for the orchestrator)
1. `docs/02` and skill `regulatory-data-apis` say `/food/event` is CAERS. openFDA now says **HFCS**.
2. The same docs say the openFDA key is optional. The authentication page now says a key "is required" (while still listing no-key limits).
