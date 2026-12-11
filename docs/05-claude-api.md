# 05 — Claude API notes (Messages API, models, tool use, streaming)

> Read from platform.claude.com docs on 2026-12-11 (Messages, Models overview, Tool use, Streaming, Rate limits, Errors).
> The Claude API is called **only from Netlify Functions**. The key lives in env var `ANTHROPIC_API_KEY`.

## Request
`POST https://api.anthropic.com/v1/messages`
Headers: `x-api-key`, `anthropic-version`, `content-type: application/json`.
The current doc examples on 2026-12-11 send `anthropic-version: 2026-10-21` (the long-standing value was `2023-06-01`). **Use the official SDK (`@anthropic-ai/sdk`)**; it sets the header and handles retries. If calling raw `fetch`, copy the version string from the current docs.

```ts
import Anthropic from "@anthropic-ai/sdk";
const client = new Anthropic({ apiKey: Netlify.env.get("ANTHROPIC_API_KEY") });
const msg = await client.messages.create({
  model: "claude-sonnet-5-5",
  max_tokens: 2048,
  system: agent.systemPrompt,            // from .claude/agents/<name>.md body
  messages: [{ role: "user", content: "Which EU rules apply to TiO2 in capsule shells?" }],
});
```
Body fields: `model`, `max_tokens`, `messages` (`{role: "user"|"assistant", content: string | blocks[]}`), optional `system`, `tools`, `tool_choice`, `stream`, `stop_sequences`, `thinking`, `metadata`.

## Models (2026-12-11)
| ID | Context / max output | Use here |
|----|----------------------|----------|
| `claude-opus-5-5` | 1M / 128K | Hard regulatory reasoning, code-change proposals |
| `claude-sonnet-5-5` | 1M / 128K | Default for agents |
| `claude-haiku-5-5` | 1M / 128K | Cheap routing, summaries, classification |
| `claude-fable-5-2` | see docs | Listed as latest; check fit |
Mapping for `.claude/agents` front matter: `opus` → `claude-opus-5-5`, `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`, `inherit`/missing → app default (`claude-sonnet-5-5`). Keep the map in one file so upgrades are one-line changes.

## Tool use (agent loop)
- Tool = `{ name, description, input_schema }` (JSON Schema); optional `strict: true`.
- If `stop_reason === "tool_use"`: run each `tool_use` block (`id`, `name`, `input`), append the assistant content unchanged, then a `user` message with `{type:"tool_result", tool_use_id, content, is_error?}`. Loop until `end_turn`.
- Other `stop_reason`s to handle: `max_tokens`, `stop_sequence`, `pause_turn` (server tool paused, resend to continue), `refusal`, `model_context_window_exceeded`.
- `tool_choice`: `auto` (default), `any`, `tool`, `none`. **Forcing `any`/`tool` returns 400 on some newer models** (incl. Opus 5.5 and Sonnet 5.5). Use `auto` plus instructions.
- Tools we give agents (all implemented in our functions, all read-only except `propose_change`): `search_ecfr`, `get_cfr_section`, `search_openfda`, `search_hts`, `read_rule_pack`, `read_repo_file` (allow-listed paths), `propose_change` (writes a **proposal** to Blobs, never to GitHub).

## Streaming
`stream: true` returns SSE: `message_start` → per block `content_block_start` / `content_block_delta` (`text_delta`, `input_json_delta`, `thinking_delta`, `signature_delta`) / `content_block_stop` → `message_delta` (`stop_reason`, cumulative `usage`) → `message_stop`. Ignore `ping`; ignore unknown event types. Errors can arrive mid-stream as `event: error` (e.g. `overloaded_error`).
In a Netlify Function, pipe the text deltas into a `ReadableStream` and return it as the `Response` body (SSE or plain text chunks).

## Errors, retries, limits
- 400 invalid_request, 401 authentication, 402 billing, 403 permission, 404, 413 too large, **429 rate_limit**, 500 api_error, 504 timeout, **529 overloaded**. Body: `{type:"error", error:{type, message}, request_id}`.
- Retry 408/409/429/5xx with backoff (0.5 → 8 s); honour `retry-after` and `x-should-retry`. SDK default: 2 retries.
- A 429 with `error.details.error_code: "enforced_spend_limit_reached"` won't clear by retrying. Show "monthly AI budget reached".
- Rate-limit headers: `anthropic-ratelimit-{requests,tokens,input-tokens,output-tokens}-{limit,remaining,reset}`.
- Set a **workspace spend limit** in the Claude Console for this app's key as a hard cost ceiling.
- Use **prompt caching** for the large, stable system prompts (agent persona + rule packs). Cached reads don't count toward input-tokens-per-minute.
- Requests that could exceed ~10 minutes must stream or use the Message Batches API. Our background-job design (see [08](08-long-running-agent-jobs.md)) keeps each call short anyway.
