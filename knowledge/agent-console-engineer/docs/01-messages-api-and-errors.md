Source: https://platform.claude.com/docs/en/api/messages , https://platform.claude.com/docs/en/api/errors , https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons
Read on: 2026-12-12 (first ~40k characters of each page verbatim; the rest of the very long Messages reference was skimmed, so its header and required-field details are marked [verify])

# Messages API, stop reasons and errors

## Request
- `POST https://api.anthropic.com/v1/messages`. Called **only from a Netlify Function**; the key is `ANTHROPIC_API_KEY` (Functions scope).
- Headers: `x-api-key`, `content-type: application/json`, `anthropic-version`. The reference labels `anthropic-version` "optional string" and doesn't show a value. Doc examples use `2026-10-21`. The official SDK sets it for us, so pin the SDK version **[verify]**.
- Body: `model`, `max_tokens`, `messages` (limit: "100,000 messages in a single request"), optional `system`, `tools`, `tool_choice`, `stream`, `thinking`.
- With server tools, `usage.output_tokens` can exceed `max_tokens` (the limit is per model call).

## Response
`{ type: "message", id, role: "assistant", content: [...], model, stop_reason, stop_sequence, usage: { input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens, … } }`

## Stop reasons (handling-stop-reasons quick reference)
| `stop_reason` | Meaning | Console does |
|---|---|---|
| `end_turn` | finished naturally | show the answer |
| `max_tokens` | hit `max_tokens` | a truncated `tool_use` must **not** run; retry with more `max_tokens` |
| `stop_sequence` | hit one of `stop_sequences` | n/a |
| `tool_use` | wants client tools | run them, send all `tool_result`s back |
| `pause_turn` | "A server-tool loop reached its iteration limit" | send the assistant content back unchanged to continue |
| `refusal` | "Claude declined to respond" (HTTP 200) | stop the job; show a neutral message; don't retry the same prompt |
| `model_context_window_exceeded` | context full | treat as truncated; summarize or end the job |

## Errors (errors page)
- Shape: `{"type":"error","error":{"type":"…","message":"…"},"request_id":"req_…"}`. The response header `request-id` has the same value, so log it and never the prompt or the key.
- 400 `invalid_request_error` · 401 `authentication_error` · 402 `billing_error` · 403 `permission_error` · 404 `not_found_error` · 409 `conflict_error` · 413 `request_too_large` · 429 `rate_limit_error` · 500 `api_error` · 504 `timeout_error` · **529 `overloaded_error`**.
- A spend-cap 429 has **no `retry-after`** and keeps failing until access resumes. Show "Claude budget reached", don't retry.
- SDK: "retries a failed request up to two times" (connection errors, timeouts, 408/409/429/5xx), backoff 0.5–8 s or `retry-after`. On Netlify's short function limit, set the SDK `timeout` and `maxRetries` so one step can't outlive the function.
- **Errors can arrive after a 200** as an SSE `error` event (doc 02). The SDK doesn't retry those.
- Size limit: 128 MB per Messages request (413 above that).
- Recent models reject a prefilled final assistant message (400) and `thinking: {type:"enabled"}` (400). Use adaptive thinking or none.
