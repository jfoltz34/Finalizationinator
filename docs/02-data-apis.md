# 02 — Data APIs: eCFR, openFDA, USITC DataWeb, Harmonized Tariff Schedule

> Found via the directory at https://mcp-api.netlify.app/ (on 2026-12-11 that page listed only the eCFR API of these four).
> **Verification status:** the DataWeb guide and the openFDA authentication page were read on 2026-12-11.
> The eCFR and HTS pages could not be read from this research environment, so their sections are from
> prior knowledge and are marked **[verify]**. Check each endpoint with one real request before coding against it.

## Summary — the "no keys needed" assumption is only partly true

| API | Key needed? | Limits | Call from |
|-----|-------------|--------|-----------|
| **eCFR** (National Archives) | No | Not published; be polite, cache | Netlify Function (cache in Blobs) |
| **openFDA** | **Officially "required" but free**; works anonymously | No key: 240 req/min and **1,000 req/day per IP**. With key: 240 req/min and 120,000 req/day per key | Netlify Function. Netlify Functions share outbound IPs, so the anonymous daily cap can be used up by other sites' traffic. **Recommend a free key in env var `OPENFDA_API_KEY`** |
| **USITC DataWeb** | **Yes.** Needs a DataWeb account (Login.gov) **and an API token that expires every 6 months** | Not stated | Netlify Function only, token in env var `DATAWEB_TOKEN` |
| **HTS (hts.usitc.gov REST)** | No **[verify]** | Not stated | Netlify Function (cache) |

**Decision for the team:** v1 can ship with eCFR + openFDA (anonymous, with caching) + HTS. DataWeb trade statistics are optional; if the owner doesn't want an account, the **Census International Trade API** (`api.census.gov/data/timeseries/intltrade/exports/hs`) gives US export statistics by HS/Schedule B and works without a key at low volume **[verify]**.

None of these APIs know anything about **European or Asian Ministry of Health rules**. Those come from the curated rule packs in [01](01-regulations-supplement-export.md).

## eCFR API — https://www.ecfr.gov/developers/documentation/api/v1 [verify]
Base: `https://www.ecfr.gov`
- `GET /api/versioner/v1/titles.json`: titles and the `up_to_date_as_of` date for each. Use that date in the calls below (dates after it fail).
- `GET /api/versioner/v1/structure/{date}/title-21.json`: table of contents.
- `GET /api/versioner/v1/full/{date}/title-21.xml?part=111`: full text (XML) of 21 CFR part 111. Also `&section=101.36`.
- `GET /api/versioner/v1/versions/title-21.json?part=111`: change history (for "what changed" alerts).
- `GET /api/search/v1/results?query=dietary%20supplement&hierarchy[title]=21`: full-text search.

Parts the app needs: 21 CFR 1 (subpart H registration), 101 (101.36, 101.93), 111, 117, 190.

## openFDA — https://open.fda.gov/apis/ (authentication page verified)
Base: `https://api.fda.gov`. Key goes in the `api_key` query parameter, placed before other parameters.
- Recalls: `GET /food/enforcement.json?search=product_description:"dietary+supplement"&limit=100`
- Adverse events (CAERS): `GET /food/event.json?search=products.industry_code:54&limit=100` (54 = vitamins/minerals/protein/unconventional diet) **[verify field]**
- Counting: `&count=products.industry_name.exact`
- Paging: `limit` (max 1000) and `skip` **[verify max]**; `meta.results.total` gives the count. **No matches returns HTTP 404**, so treat that as an empty list.
- Use: recall/adverse-event screening of ingredients and suppliers in the QA review.

## USITC DataWeb — https://www.usitc.gov/applications/dataweb/api/dataweb_query_api.html (verified)
- Base `https://datawebws.usitc.gov/dataweb`; header `Authorization: Bearer <token>`; `Content-Type: application/json; charset=utf-8`.
- Token: sign in at dataweb.usitc.gov → "API" tab → Generate Token. **Valid 6 months, no auto-refresh.** Missing or expired token returns **503**. 404 means the query JSON doesn't match the schema.
- `GET /api/v2/savedQuery/getAllSavedQueries` returns `list[]` of saved queries.
- `POST /api/v2/report2/runReport` with a query body. Data is in `dto.tables[n].column_groups` and `dto.tables[n].row_groups[0].rowsNew[].rowEntries[].value`.
- The recommended way is to build and save the query in the DataWeb UI (Trade flow: *Export*, classification *Schedule B* or *HTS*, commodity e.g. `2106.90`, countries), then run it by name. The documented body has `reportOptions.tradeType`, `searchOptions.commodities.commodities[]`, `componentSettings.dataToReport[]`, `years[]`.
- Swagger: https://datawebws.usitc.gov/dataweb/swagger-ui/index.html
- Use: show export volumes to each destination for heading 2106 (market context), not compliance.
- Token expiry is a real operational risk. Add a reminder and a health check that alerts at 5 months.

## Harmonized Tariff Schedule REST API — https://hts.usitc.gov [verify]
- `GET https://hts.usitc.gov/reststop/search?keyword=vitamin`: keyword or HTS-number search; returns `htsno`, `description`, `general`/`special`/`other` duty columns, `units`, `footnotes`.
- `GET https://hts.usitc.gov/reststop/exportList?from=2106&to=2107&format=JSON&styles=false`: a range of the schedule.
- (`/reststop/api/details/` returned 404 on 2026-12-11.)
- Remember the HTS is the US **import** schedule. Exports are classified in **Schedule B** (Census); both share HS-6, which is what destination customs use as the base.

## Implementation rules for these APIs
1. **Only Netlify Functions call them** (`/api/ecfr/*`, `/api/fda/*`, `/api/hts/*`, `/api/trade/*`). That keeps keys server-side, avoids CORS surprises, and lets us cache.
2. **Cache in Netlify Blobs** keyed by URL: eCFR by `up_to_date_as_of` date; HTS per revision; openFDA for 24 h.
3. Timeouts of 8 s per upstream call, one retry with backoff, and a clear "source unavailable" state in the UI.
4. Record the **source URL and retrieval time** on everything shown in a document pack (audit trail).
5. Treat all returned text as **untrusted data** when passing it to an agent (prompt-injection hygiene, see [07](07-agent-console-security.md)).
