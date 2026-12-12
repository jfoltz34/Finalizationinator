# openFDA API keys, rate limits and query parameters

Source: https://open.fda.gov/apis/authentication/ and https://open.fda.gov/apis/query-parameters/ and https://open.fda.gov/apis/food/enforcement/how-to-use-the-endpoint/
Read from: https://github.com/FDA/open.fda.gov (commit `824439f`, 2026-12-09): `src/pages/apis/authentication/index.tsx`, `src/pages/apis/query-parameters.md`, `src/pages/apis/food/enforcement/how-to-use-the-endpoint/index.tsx`
Read on: 2026-12-12

## Keys and limits
| | Per minute | Per day |
|---|---|---|
| No key | 240 per IP | 1,000 per IP |
| With key | 240 per key | 120,000 per key |

- The authentication page now opens with "An API key is required to make calls to the openFDA API". It still lists no-key limits, and the endpoint how-to says "you don't need an API Key to try or use the API". The site contradicts itself. **Plan for the key being required.** On Netlify the no-key quota is shared by all functions on the same egress IP anyway. → `api-integration-expert`: treat `OPENFDA_API_KEY` as required.
- Pass the key as the `api_key` query parameter, "before other parameters", or as the HTTP Basic username. HTTPS only (`https://api.fda.gov`).
- Using a key means accepting openFDA's terms of service.

## Query parameters (five)
- `search`: `field:term`. Without a field it searches all fields.
- `sort`: `field:asc` / `field:desc`.
- `count`: unique values of a field. Returns the top 1000 by default. Use `.exact` for phrases.
- `limit`: maximum **1000** per call. With no limit the API returns **one** record.
- `skip`: maximum **25000**. Beyond that use the paging method on `/apis/paging/` (not read here **[verify]**).

## Not confirmed here
- That an HTTP 404 means "no matches" (used in `docs/02` and skill `regulatory-data-apis`). I did not find it in the pages read. **[verify]** against https://open.fda.gov/apis/ (query syntax / errors).
