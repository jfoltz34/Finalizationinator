Source: https://open.fda.gov/apis/query-parameters/ , https://open.fda.gov/apis/advanced-syntax/ , https://open.fda.gov/apis/dates-and-ranges/ , https://open.fda.gov/apis/query-syntax/ , https://open.fda.gov/apis/missing-values/ , https://open.fda.gov/apis/wildcard-search/
Read from: https://raw.githubusercontent.com/FDA/open.fda.gov/master/src/pages/apis/{query-parameters.md, advanced-syntax.md, dates-and-ranges.md, query-syntax/index.tsx, missing-values/index.tsx, wildcard-search/index.tsx, _explorers.yaml} (FDA/open.fda.gov repo, commit 824439f)
Read on: 2026-12-12

# openFDA query syntax

Five parameters: `search`, `sort`, `count`, `limit`, `skip`. Parameters are joined with `&`; the search itself is `search=field:term` (one `=`, one `:`).

| Need | Syntax (from the docs) |
|------|------------------------|
| One term | `search=field:term` |
| Both terms | `search=field:term+AND+field:term` |
| Either term | `search=field:term+field:term` (a plain space/plus between terms = OR) |
| Spaces | use `+` instead of a space |
| Exact phrase | double quotes: `"multiple+myeloma"` |
| Grouping | parentheses: `field:(a+OR+b+OR+c)`; `(group)+AND+serious:2` |
| Inclusive range | `[min+TO+max]`, works for dates (`[2004-01-01+TO+2005-01-01]`; the food examples use `[20040101+TO+20131231]`), numbers, strings |
| Sort | `sort=report_date:desc` (`:asc` / `:desc`) |
| Count | `count=field`; counts unique values over the records matched by `search`; default returns the 1000 most frequent values |
| Exact (whole-phrase) counting | add `.exact`: `count=voluntary_mandated.exact`. Without it each word is counted separately |
| Missing / present | `search=_missing_:field`, `search=_exists_:field` |
| Wildcard | `*` only (zero or more chars). Regular field = case-insensitive (`recalling_firm:*natur*`); `.exact` field = case-sensitive (`recall_number.exact:F-*-2023`) |

Defaults: with no `limit` the API returns **one** record. Max `limit` = 1000; max `skip` = 25000 (see doc 02).

## For this project
- Build the `search` string from helpers that escape user input (strip quotes, spaces to `+`). Never concatenate raw user text: a stray quote or `+OR+` changes the query (example 02 tests this).
- Use `.exact` for `count` on text fields (e.g. `count=products.industry_name.exact`).
- Dates in food endpoints are `YYYYMMDD` strings in the examples/fixtures.
