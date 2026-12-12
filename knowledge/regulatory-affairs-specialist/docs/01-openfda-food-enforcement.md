# openFDA food recall enforcement reports (`/food/enforcement`)

Source: https://open.fda.gov/apis/food/enforcement/ (and `/searchable-fields/`, `/example-api-queries/`, `/understanding-the-api-results/`, `/data/res/`)
Read from: https://github.com/FDA/open.fda.gov (commit `824439f`, 2026-12-09): `src/pages/apis/food/enforcement/*`, `src/constants/fields/foodenforcement.yaml`, `src/pages/data/res/_meta.yaml`
Read on: 2026-12-12

## What it is
- Data from FDA's **Recall Enterprise System (RES)**: food recalls once FDA has **classified** them. Updated **weekly**. The overview says records cover "2004-present"; the endpoint metadata gives a start of 2009-01-01 for date filtering. Treat early years as patchy.
- Recalls are "almost always voluntary". Every recall FDA monitors appears in the weekly Enforcement Report once classified, even if no press release went out.
- **The status is frozen at classification time.** FDA "does not update the status of a recall after the recall has been classified", and says the data should not be used "to track the lifecycle of a recall". Show `status` as "status when reported", never as current.
- The report format changed in **June 2012**. Older records lack `event_id`, `status`, `city`, `state`, `country`, `voluntary_mandated`, `initial_firm_notification`, `recall_initiation_date`.

## Fields we use for QA screening
| Field | Use |
|-------|-----|
| `classification` | `Class I` (serious harm or death, e.g. undeclared allergens), `Class II` (temporary or slight harm), `Class III` (unlikely harm but violates labelling or manufacturing law). Exact-match field. |
| `product_description`, `reason_for_recall` | Free text. Search ingredient names here (e.g. gelatin supplier, botanical). |
| `recalling_firm` | Exact-match. Screens our own company and our suppliers. |
| `code_info` | Lot numbers and dates. Match against our lots. |
| `report_date`, `recall_initiation_date`, `termination_date` | Dates as `YYYYMMDD`. Range syntax `[20240101+TO+20241231]`. |
| `voluntary_mandated`, `distribution_pattern`, `country`, `product_type` | Context. |

## Query patterns (from the official examples)
- `food/enforcement.json?search=classification:"Class+III"&limit=1`: quoted phrases, `+` for spaces.
- `food/enforcement.json?search=report_date:[20040101+TO+20131231]&limit=1`: date range.
- `food/enforcement.json?count=voluntary_mandated.exact`: use `.exact` when counting, or the API counts single words ("Firm", "Initiated").

## For this app
- QA risk view: search `reason_for_recall` and `product_description` for each ingredient, plus `recalling_firm` for the company and key suppliers. Show the classification, report date, the "status when reported" label and the source URL with retrieval time.
- Not a compliance source for any destination country. It is US recall history only.
- Disclaimer from the page: the data "should not be used as a method to collect data to issue alerts to the public".
