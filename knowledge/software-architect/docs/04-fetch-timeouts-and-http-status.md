Source: MDN (from github.com/mdn/content): https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch, https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static, https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Retry-After, https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/409 (also /422, /423, /429, /503), https://developer.mozilla.org/en-US/docs/Web/API/Response
Read on: 2026-12-12

# Fetch, timeouts and status codes for our Function contracts

## Fetch (Using Fetch)
- `fetch()` "will reject the promise on some errors, but not if the server responds with an error status like 404". **Always check `response.ok`** (true for 200–299) or `status` before reading the body.
- Cancel with an `AbortController`: `fetch` then rejects with `AbortError`. If the abort comes after headers but before the body is read, reading the body rejects too.
- A body can be read only once (locked/disturbed streams). Use `response.clone()` if two readers are needed.

## `AbortSignal.timeout(ms)`
- Returns a signal that aborts "with a `TimeoutError` DOMException". Distinguish it with `err.name === "TimeoutError"`; a manual abort gives `AbortError`.
- The timer counts "active rather than elapsed time" (paused in a suspended worker or bfcache).
- It "does not provide a way to cancel its timeout". To combine a timeout with a user cancel, use `AbortSignal.any([AbortSignal.timeout(ms), controller.signal])`.
- In Functions, every upstream call (Claude, GitHub, eCFR, openFDA) gets a timeout well under the function's own limit (docs/04, docs/08). A step that runs out of time saves its state and returns, and doesn't wait to be killed.

## Status codes we use, and what MDN says they mean
| Code | MDN | Our use |
|---|---|---|
| 409 Conflict | "a request conflict with the current state of the target resource" | `step_mismatch`: client's `expectStep` is stale. Also a proposal whose base SHA moved |
| 422 Unprocessable Content | syntax fine, but "unable to process the contained instructions"; "repeating the request without modification will fail with the same error" | proposal valid JSON but fails schema/path rules (don't retry) |
| 423 Locked | resource "is locked"; body should be WebDAV XML | **not used**: WebDAV-specific. A busy job is `409 job_busy` with `Retry-After` instead (CONTRACT.md) |
| 429 Too Many Requests | rate limiting; "A `Retry-After` header may be included" | per-session and per-IP limits, always with `Retry-After` |
| 503 Service Unavailable | "the server is not ready to handle the request" | an upstream (Claude, GitHub, a data API) is down, with `Retry-After` when known. Per-client limits use 429, not 503 |

`Retry-After` is either `<delay-seconds>` or an `<http-date>`. It applies to 503 ("how long the service is expected to be unavailable") and 429 ("how long to wait"). Clients must parse both forms. See api-integration-expert example 01's `parseRetryAfter`.

Worked contract: [examples/03](../examples/03-step-endpoint-contract/CONTRACT.md).
