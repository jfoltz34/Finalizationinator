# Example 02: SSE parser and Claude stream folder

**Goal:** turn Claude's raw SSE bytes into a final message and live text, server-side, so the browser only gets our own small events ([docs/02](../../docs/02-streaming.md)).

**Files:** `sse.mjs` (`parseSSE` with no dependencies, `foldClaudeStream`, `StreamError`), `fixture-tool-use.sse` (text plus a `tool_use` stream), `fixture-error.sse` (a mid-stream `overloaded_error`), and `sse.test.mjs`.

**What the tests prove:**
- The result is identical for every chunk size, including 1-byte splits; multibyte characters split across chunks survive.
- CRLF, comments and multi-line `data` are handled. **An unterminated final event is discarded**, as the SSE spec requires, so a cut connection shows up as "Stream ended before message_stop", never as success.
- Unknown events and deltas are ignored; `ping` is skipped.
- A mid-stream `error` event throws `StreamError` carrying the partial text.
- Invalid tool JSON is flagged as `input_invalid` with **no `input`**, so the tool can't run.
- Cross-check: the official SDK's stream helper and our folder agree on the same bytes. It imports `makeClient` from example 01 (needs that folder's `node_modules`).

**Fixed during verification (2026-12-12):** the orchestrator's first run found two bugs, which are fixed now. The fixture was missing the blank line that ends the last event, and the parser accepted that unterminated event while the SDK (correctly) dropped it. Invalid tool JSON also left the placeholder `input: {}` in place.

**Verified:** `# pass 9`, `# fail 0` (Node 22.23.5, run next to example 01).
