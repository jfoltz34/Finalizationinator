Source: https://platform.claude.com/docs/en/build-with-claude/streaming
Read on: 2026-12-12 (first ~40k of ~53k characters verbatim)

# Streaming (SSE)
- `"stream": true` returns server-sent events. Each has `event: <name>` and a JSON `data` whose `type` matches.
- Order: `message_start` ("a `Message` object with empty `content`"), then for each block `content_block_start`, zero or more `content_block_delta`, `content_block_stop`. Then one or more `message_delta`, then `message_stop`.
- "Event streams might also include any number of `ping` events." Ignore them. "Handle unknown event types gracefully" (new ones may be added).
- Delta types: `text_delta` (`text`), `input_json_delta` (`partial_json`), `thinking_delta` (`thinking`), `signature_delta` (`signature`, just before `content_block_stop`).
- **Tool input:** the `tool_use` block starts with `"input": {}`. Arguments come as `partial_json` strings (the first may be `""`). Concatenate them and `JSON.parse` once at `content_block_stop`. The final input is always an object. If it doesn't parse (e.g. a `max_tokens` cut), the tool must not run.
- **Usage in `message_delta` is cumulative.** Overwrite, don't add.
- **Mid-stream errors:** `event: error` with `{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}`, after HTTP 200. Partial text can be shown as "interrupted"; `tool_use` and `thinking` blocks can't be partially recovered.
- `redacted_thinking` blocks and server-tool results arrive whole, with no deltas.

## Console rule
The browser never sees Claude's raw stream. The chat Function folds it (example 02) and re-emits **our own** small events (`text`, `status`, `done`, `error` with `requestId`) to the page. Tool calls run server-side between steps (docs/08 step loop).
