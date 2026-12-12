# openFDA food and dietary-supplement adverse events (`/food/event`): now HFCS, not CAERS

Source: https://open.fda.gov/apis/food/event/ and https://open.fda.gov/data/hfcs/
Read from: https://github.com/FDA/open.fda.gov (commit `824439f`, 2026-12-09): `src/pages/apis/food/event/*`, `src/pages/data/hfcs/_meta.yaml`, `src/constants/fields/foodevent.yaml`
Read on: 2026-12-12

## Change to note
The current openFDA site describes `/food/event` as data from the **Human Foods Complaint System (HFCS)**. The endpoint label is "HFCS Reports". It no longer names CAERS. The endpoint path is unchanged. Our docs (`docs/01`, `docs/02`, skill `regulatory-data-apis`) still say "CAERS". UI text and citations should say "FDA adverse event and complaint reports (HFCS, via openFDA)". The HFCS dataset page gives the time start as "Q1 2014", while endpoint metadata starts at 2004-01-01 **[verify the coverage on fda.gov HFCS page]**.

## What the reports are and are not
- Reports of adverse health effects **and product complaints** for foods and dietary supplements, including "product quality problems".
- Reporting is voluntary for consumers and clinicians. For dietary supplements, "manufacturers, packers, and distributers must notify the FDA if they receive reports about serious adverse events". (This is the US mandatory-reporting duty. Our own SAE process is evidence QA may cite. The statute itself was not read here **[verify]**.)
- **No causation.** "A causal relationship cannot be established between product and reactions listed in a report." When a report lists several products and reactions, no product is linked to any specific reaction. Counts reflect use volume and reporting effort, not risk.

## Fields we use
| Field | Notes |
|-------|-------|
| `products[].industry_code` / `industry_name` | **`54` = "Vit/Min/Prot/Unconv Diet(Human/Animal)"**: the supplement code. Also `50` colour additives. |
| `products[].name_brand` | Brand as reported. |
| `products[].role` | `Suspect`, `Concomitant`, `Not Available`. Filter to `Suspect` for our screening. |
| `reactions[]` | MedDRA terms in **British English**, e.g. `DIARRHOEA`. Search and display accordingly. |
| `outcomes[]`, `consumer.age`/`age_unit`/`gender` | Context. |
| `date_created` (received by FDA), `date_started` (event start), `report_number` | |

Official example: `food/event.json?search=products.industry_code:23&count=reactions.exact`. Use `.exact` for whole-phrase counts.

## For this app
- Screening query shape: `search=products.industry_code:54+AND+products.role:Suspect+AND+products.name_brand:"<brand>"` **[verify the AND syntax against the query-syntax page before coding]**.
- Always print the no-causation disclaimer next to any count shown to users.
