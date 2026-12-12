Source: https://open.fda.gov/apis/food/event/ (+ /searchable-fields/)
Read from: https://raw.githubusercontent.com/FDA/open.fda.gov/master/src/constants/fields/foodevent.yaml, src/pages/apis/food/event/{_meta.yaml, _explorers.yaml, understanding-the-api-results/_examples.json}
Read on: 2026-12-12

# openFDA food adverse events (CAERS): `/food/event.json`

Official description: adverse events submitted to FDA about foods and dietary supplements (and, per the field file, cosmetics). Data starts **2004-01-01**.

## Searchable fields
| Field | Meaning | Exact? |
|-------|---------|--------|
| `report_number` | Report id | no |
| `date_created` | Date FDA received the report | no (date) |
| `date_started` | Date the event is considered to have started | no (date) |
| `consumer.age`, `consumer.age_unit` | age + unit (`Day(s)`..`Decade(s)`, `Not Available`) | no |
| `consumer.gender` | `Female`, `Male`, `Not Available` | no |
| `products.industry_code` | FDA industry code (string). **`54` = "Vit/Min/Prot/Unconv Diet(Human/Animal)"**, i.e. supplements; `53` cosmetics; `33` candy; `41` dietary conventional food/meal replacements | no |
| `products.industry_name` | industry name | yes |
| `products.name_brand` | reported brand | yes |
| `products.role` | `Suspect`, `Concomitant`, `Not Available` | yes |
| `reactions` | MedDRA terms, British English (e.g. `DIARRHOEA`), array | yes |
| `outcomes` | e.g. `HOSPITALIZATION`, `VISITED AN ER`, `LIFE THREATENING`, `DEATH`, `DISABILITY`, `NON-SERIOUS INJURIES/ ILLNESS`, ... array | yes |

This confirms the `products.industry_code:54` guess in docs/02 (the **[verify field]** there can be cleared; the code list is in the field file).

## Official example queries
- `food/event.json?search=date_started:[20040101+TO+20160101]&limit=1`
- `food/event.json?search=products.industry_code:23&limit=1`
- `food/event.json?search=products.industry_code:23&count=reactions.exact`

## Sample result shape (from the site's example)
`{ report_number, date_created, date_started, consumer:{gender,age,age_unit}, products:[{name_brand, industry_name, industry_code, role}], reactions:[...], outcomes:[...] }`

## For this project
- Screening by *brand/ingredient* is weak here: there is no ingredient field, only `products.name_brand` and free reaction terms. Use `industry_code:54` + `count=reactions.exact` for context, and say that a report is an unverified complaint, not proof of causation (CAERS reports are unvalidated per the disclaimer).
- Consumer age/gender are personal-ish data: show aggregates, avoid storing individual reports beyond cache.
