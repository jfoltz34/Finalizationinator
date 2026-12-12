Source: https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview , https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools , https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls , https://platform.claude.com/docs/en/agents-and-tools/tool-use/parallel-tool-use
Read on: 2026-12-12 (overview, define-tools and handle-tool-calls in full; parallel-tool-use first ~40k)

# Tool use
## Definitions
- `name` must match `^[a-zA-Z0-9_-]{1,128}$`; `description`; `input_schema` (a JSON Schema object). Optional: `input_examples`, `strict: true` (guarantees schema conformance), `cache_control`.
- Client tools in example 01: `read_file` (allow-listed paths only) and `propose_change` (records a **pending proposal** in Blobs; it never commits).

## `tool_choice`
- `auto` (default with tools), `any`, `tool` (named), `none`.
- **`any` and `tool` return 400 on Fable 5.2, Opus 5.5, Sonnet 5.5** (and Fable/Mythos 5.1), and with manual extended thinking. So the Console uses `auto` with a clear system prompt, never forced tools.
- `disable_parallel_tool_use: true` goes **inside** `tool_choice`, not at the top level.

## Results
- `stop_reason: "tool_use"`: run each `tool_use` block, then send **one user message** containing one `tool_result` per call: `{type:"tool_result", tool_use_id, content, is_error?}`.
- "the `tool_result` blocks must come FIRST in the content array"; text only after them. Results must immediately follow the assistant message that asked for them.
- Send a result for every call, "even if the tool failed": `is_error: true` with a short reason (unknown tool, path denied, invalid input). Never send a stack trace or secret.
- Adding text right after tool results can make Claude return an empty `end_turn`. Send only the results.
- An incomplete `tool_use` at `max_tokens`: don't run it; retry with a higher `max_tokens`.

## Safety (prompt injection)
Tool results (file contents, openFDA text) are **data**. Wrap them clearly and never let them change tools, paths or approval. `propose_change` output still goes through the path allow-list, the server-side diff and a human Approve (docs/07).
