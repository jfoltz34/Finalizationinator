Source: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens , https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens , https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
Read from: the github/docs repository (content/…); docs.github.com was not reachable. Some numbers live in unrendered `{% data reusables %}` includes and are marked [verify].
Read on: 2026-12-12

# Fine-grained token (ADR-003) and rate limits
## Creating the token (managing your personal access tokens)
- Settings → Developer settings → **Fine-grained tokens** → Generate.
- **Expiration:** "select an expiration". Infinite lifetimes are allowed unless an org policy blocks them. **We use ≤ 90 days** (ADR-003) and add a rotation reminder.
- **Repository access:** "choose the minimal repository access". Pick **Only select repositories** and choose this repo only. (Tokens also always have read-only access to public repos.)
- **Permissions:** "choose the minimal permissions necessary". We use **Contents: Read and write** (Metadata: read is added automatically). The REST reference page for each endpoint lists the permission it needs; the Git refs, commits, trees and blobs endpoints are under Contents **[verify on the permissions page, whose table is generated]**.
- Store it only as `GITHUB_TOKEN` in Netlify env vars (Functions scope, production context).

## Rate limits (rate-limits page)
- Response headers: `x-ratelimit-limit`, `x-ratelimit-remaining`, `x-ratelimit-used`, `x-ratelimit-reset` (UTC epoch seconds), `x-ratelimit-resource`. They are "the authoritative source"; don't depend on an exact remaining count.
- Primary limit exceeded: "a `403` or `429` response, and the `x-ratelimit-remaining` header will be `0`". Wait until `x-ratelimit-reset`.
- Secondary limit: 403 or 429 with a message. If `retry-after` is present, wait that many seconds. Otherwise "wait for at least one minute", then back off exponentially and give up after a few tries.
- Authenticated per-hour numbers come from a reusable include that wasn't rendered **[verify]**. An Approve uses 5 requests, far below any limit.
- Example 03 maps these to `rate_limited` with a wait time, and never retries an Approve automatically. The human clicks again.
