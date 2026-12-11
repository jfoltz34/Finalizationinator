---
name: http-integration-patterns
description: 'Make reliable outbound HTTP calls from Netlify Functions: timeouts, retries, caching, error mapping and fixtures. Use when writing any upstream API client.'
---
# HTTP integration patterns

- Timeout every call (`AbortSignal.timeout(8000)`); never let one upstream eat the function's time budget.
- Retry once (twice max) on network errors, 429 and 5xx, with jittered backoff; honour `Retry-After`. Never retry 4xx validation errors.
- Cache GETs in Blobs `cache` keyed by normalized URL: eCFR by issue date, HTS per revision, openFDA 24 h. Return `{data, fetchedAt, source}`.
- Normalize responses into our types at the edge of the client; validate shape (zod/ajv). On mismatch, log and return 502 "source format changed".
- Map errors for users: 502 "source unavailable", 503 "credentials expired" (DataWeb), with a request id. Never forward upstream bodies or secrets.
- Keep keys in env vars and send them only in headers or params to their own host.
- Save recorded fixtures under `tests/fixtures/<api>/` for unit tests; a weekly live contract check catches API drift.
