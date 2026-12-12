Source: https://open.fda.gov/apis/food/enforcement/ (+ /searchable-fields/, /how-to-use-the-endpoint/)
Read from: https://raw.githubusercontent.com/FDA/open.fda.gov/master/src/constants/fields/foodenforcement.yaml, src/pages/apis/food/enforcement/{_meta.yaml, _explorers.yaml, how-to-use-the-endpoint/index.tsx, understanding-the-api-results/_examples.json}
Read on: 2026-12-12

# openFDA food enforcement (recalls): `/food/enforcement.json`

Description (official): recalls are an alternative way of removing or correcting marketed products that violate FDA-administered laws. Data starts **2009-01-01** (`start: 20090101` in the endpoint metadata).

## Searchable fields (top-level)
| Field | Meaning (from field file) | Exact? |
|-------|---------------------------|--------|
| `product_description` | Brief description of the recalled product | no (analysed text) |
| `reason_for_recall` | How the product violates the FD&C Act etc. | no |
| `recalling_firm` | Firm that initiated (or is primarily responsible for) the recall | yes |
| `classification` | `Class I` / `Class II` / `Class III` (relative health hazard; I most serious, e.g. undeclared allergens) | yes |
| `status` | `On-Going`, `Completed`, `Terminated`, `Pending` | yes |
| `voluntary_mandated` | Who initiated; sample counts show `Voluntary: Firm Initiated`, `FDA Mandated`, `Voluntary: FDA Requested` | yes |
| `recall_number` | FDA tracking designation (e.g. pattern `F-*-2023`) | yes |
| `event_id` | Recall event number | no |
| `report_date` | Date FDA issued the enforcement report (date) | no |
| `recall_initiation_date`, `center_classification_date`, `termination_date` | dates | no |
| `distribution_pattern`, `code_info`, `more_code_info`, `product_quantity`, `product_code` | free text | no |
| `city`, `state`, `country`, `address_1`, `address_2` | recalling firm location | yes |
| `product_type` | `Food` for this endpoint | yes |
| `initial_firm_notification` | how the firm notified consignees | yes |
| `openfda.*` | harmonised drug identifiers; the sample result shows `"openfda": {}` (empty for food) | - |

"Exact" = the field file's `is_exact`. Use `.exact` suffix for counts / case-sensitive wildcard on those.

## Official example queries (verbatim patterns)
- `food/enforcement.json?search=report_date:[20040101+TO+20131231]&limit=1`
- `food/enforcement.json?search=classification:"Class+III"&limit=1`
- `food/enforcement.json?count=voluntary_mandated.exact`
- `food/enforcement.json?search=recalling_firm:*natur*&limit=10`
- `search=distribution_pattern:"nationwide"` (how-to page, 5 records)

## For this project
- Supplement screen: `product_description:"dietary+supplement"` (from docs/02) or by ingredient/supplier name in `recalling_firm` / `product_description`; sort `report_date:desc`; show `classification`, `reason_for_recall`, `report_date`, `recall_number`, plus source URL + fetchedAt.
- Recall text is third-party text: render as data, never pass to an agent as instructions.
