Source: https://www.usitc.gov/applications/dataweb/api/dataweb_query_api.html (Swagger: https://datawebws.usitc.gov/dataweb/swagger-ui/index.html)
Read from: the official page itself, read by the lead session on 2026-12-11 (usitc.gov is blocked for this team's sandbox)
Read on: 2026-12-11

# USITC DataWeb API (U.S. trade statistics)

What the page says:
- **Requires a registered DataWeb account and an API key.** "API keys are valid for a duration of six months, do not automatically refresh, and must be regenerated after the previous key's expiration date." Sign-in is through Login.gov. After signing in: the **API** tab → **Generate Token**.
- Base URL `https://datawebws.usitc.gov/dataweb`. Headers: `Content-Type: application/json; charset=utf-8` and `Authorization: Bearer <token>`.
- **Recommended method:** build and save a query in the DataWeb UI, then run it through the API so results match the UI exactly.
  - `GET /api/v2/savedQuery/getAllSavedQueries` returns `{ list: [...] }`; pick a query by `savedQueryName`.
  - `POST /api/v2/report2/runReport` with that query object as the body.
- Response parsing: column labels come from `dto.tables[n].column_groups` (nested `columns` and `label`), and rows from `dto.tables[n].row_groups[0].rowsNew[].rowEntries[].value`. `n` is the index of the selected summable measure.
- Alternative method: copy the `runReport` request payload from the browser's DevTools and send it.
- Query body fields seen in the documented example: `reportOptions.tradeType` (e.g. `"Import"`), `reportOptions.classificationSystem` (`"HTS"`), `searchOptions.commodities.commodities[]`, `searchOptions.componentSettings.dataToReport[]`, `years[]`, `timeframeSelectType`, `countries`.
- **Errors:** 503 "usually means that the API token is missing, expired, or incorrect"; 404 means the request "does not match the expected schema" (or the saved query doesn't exist); 200 is good.

## How we use it
- Optional market context (exports of HS 2106 to each destination), never compliance.
- `DATAWEB_TOKEN` is a Netlify env var (Functions scope). It expires every 6 months: add a reminder at 5 months and map 503 to "DataWeb token expired, ask the owner to renew it".
- Prefer saved queries (`Export`, Schedule B or HTS, commodity `2106.90…`).

## Not confirmed
- Rate limits are not stated on the page.
- The exact export-flow field values (`"Export"` vs other labels, the Schedule B classification code) were not in the example. Copy them from a saved query **[verify]**.
