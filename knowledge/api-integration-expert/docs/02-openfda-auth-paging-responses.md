Source: https://open.fda.gov/apis/authentication/ , https://open.fda.gov/apis/paging/ , https://open.fda.gov/apis/anatomy-of-a-response/ , https://open.fda.gov/apis/query-parameters/
Read from: https://raw.githubusercontent.com/FDA/open.fda.gov/master/src/pages/apis/{authentication/index.tsx, paging.md, anatomy-of-a-response/index.tsx, query-parameters.md}
Read on: 2026-12-12

# openFDA authentication, rate limits, paging, response shape

## Authentication and limits (official wording summarised)
- The page says an API key "is required" and "free of charge"; the limits below show anonymous calls still work (docs/02 of this repo says the same).
- **No key:** 240 requests/minute per IP, **1,000 requests/day per IP**. **With key:** 240/minute per key, **120,000/day per key**. Higher needs: contact open@fda.hhs.gov.
- Pass the key as `api_key=<key>` **before other parameters**, or as the Basic-auth *username* (`Authorization: Basic <base64("key:")>`, empty password).
- **HTTPS only**, host `https://api.fda.gov`.
- Project impact: Netlify Functions share outbound IPs, so the 1,000/day anonymous quota can be eaten by others. Use env var `OPENFDA_API_KEY` (Functions scope), never log full URLs (strip `api_key`), never put it in a cache key.

## Paging
- `limit` max **1000**; `skip` max **25000**. Paging with skip/limit reaches up to **26,000** hits.
- Beyond that: (a) download the dataset files, or (b) **search_after**: run the first query WITHOUT `skip`, with a `sort`; read the HTTP `Link` response header; follow its `rel="next"` URL (it carries `search_after`); repeat until no `Link` header. `skip` and `search_after` cannot be combined.
- Project impact: a `fetch` client must read `res.headers.get('link')` for this; our dietary-supplement screens should narrow with `search` instead of paging deeply.

## Response shape (non-count queries)
`{ meta: { disclaimer, license, last_updated, results: { skip, limit, total } }, results: [ ... ] }`.
Count queries return `{ meta: { disclaimer, terms, license, last_updated }, results: [ { term, count } ] }` (no `results` pagination block in the documented sample).
Show `meta.last_updated` with results: it is when the openFDA API data was last updated, not the newest record's date. `meta.disclaimer` says do not rely on openFDA for medical decisions: carry it through to any UI/doc.

## Not found in the repo source
The "no match = HTTP 404" behaviour and its error body are **not documented in the site source I read** (a grep for 404 / NOT_FOUND / "No matches found" found nothing relevant). docs/02-data-apis.md of this repo states 404 = no matches. Keep that handling (treat 404 as empty) but mark it **[verify with one real request]**.
