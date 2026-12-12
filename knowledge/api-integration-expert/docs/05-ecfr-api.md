Source: https://www.ecfr.gov/developers/documentation/api/v1 (OpenAPI spec: https://www.ecfr.gov/developers/documentation/api/v1.json)
Read from: the official page itself, read by the lead session on 2026-12-11 (www.ecfr.gov is blocked for this team's sandbox, so it was read once through the Firecrawl connector after the user approved it)
Read on: 2026-12-11

# eCFR API (Electronic Code of Federal Regulations, Office of the Federal Register)

What the page says:
- **Base URL:** `https://www.ecfr.gov`. **No key, no sign-up.**
- Three services:
  - **Admin**: `GET /api/admin/v1/agencies.json`; `GET /api/admin/v1/corrections.json`; `GET /api/admin/v1/corrections/title/{title}.json`.
  - **Search** ("historical search of the eCFR"): `GET /api/search/v1/results`, `/count`, `/summary`, `/counts/daily`, `/counts/titles`, `/counts/hierarchy`, `/suggestions`.
  - **Versioner** ("access CFR content and structure files through JSON and XML"):
    - `GET /api/versioner/v1/titles.json`: "summary information about each title" (use it to find the latest issue date per title).
    - `GET /api/versioner/v1/structure/{date}/title-{title}.json`: structure (table of contents).
    - `GET /api/versioner/v1/full/{date}/title-{title}.xml`: "Source XML for a title or subset of a title. **Requests must include Accept-Encoding that permits compression.**"
    - `GET /api/versioner/v1/versions/title-{title}.json`: "an array of all sections and appendices inside a title" (version history).
    - `GET /api/versioner/v1/ancestry/{date}/title-{title}.json`: all ancestors of a node up to the title.
    - `GET /api/versioner/v1/images.json`.

## How we use it
- Titles needed: **21 CFR** parts 1 (subpart H, facility registration), 101 (101.36, 101.93), 111, 117, 190.
- Always read `titles.json` first and use a date no later than the title's latest issue date.
- Ask for a subset (`?part=111`, `?section=101.36`) rather than the whole title, and send `Accept-Encoding: gzip`.
- Cache by `(title, part/section, issue date)` in Blobs; the text only changes when a new issue date appears.

## Not confirmed (left out of the notes)
The exact query-parameter names for subsets and search filters (`part`, `section`, `hierarchy[title]`, `agency_slugs[]`) and the point-in-time start date were **not** on the page text read. Check them in `v1.json` before relying on them **[verify]**. Example 03 uses `part`/`section` and marks this.
