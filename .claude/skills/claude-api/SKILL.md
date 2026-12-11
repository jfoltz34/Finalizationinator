---
name: claude-api
description: 'Call the Claude Messages API from Netlify Functions: models, tool-use loop, streaming, errors and cost. Use when building the Agent Console chat, jobs or any Claude call.'
---
# Claude API (details: [05](../../../docs/05-claude-api.md))

- Server-side only, `@anthropic-ai/sdk`, key `ANTHROPIC_API_KEY`. The SDK sets `anthropic-version` and retries; raw fetch must copy the current version header from the docs.
- Models: `claude-opus-5-5`, `claude-sonnet-5-5` (default), `claude-haiku-5-5`, `claude-fable-5-2`. Map agent `model:` aliases opus/sonnet/haiku/fable/inherit in one place.
- System prompt = the agent body + its preloaded skills (as Claude Code does). Use prompt caching for this stable prefix.
- Tool loop: on `stop_reason: "tool_use"`, run each `tool_use` block, append the assistant content unchanged, then a user turn of `tool_result`s (`is_error` on failure). Handle `end_turn`, `max_tokens`, `pause_turn`, `refusal`, `model_context_window_exceeded`. Use `tool_choice: auto`; forced `any`/`tool` is rejected on newer models.
- Streaming SSE: `message_start` → `content_block_start/delta/stop` (`text_delta`, `input_json_delta`) → `message_delta` → `message_stop`; ignore `ping` and unknown events; handle in-stream `error`.
- Errors: retry 429/529/5xx with backoff, honour `retry-after`; 429 `enforced_spend_limit_reached` = stop and tell the user.
- Cost: per-step `max_tokens`, per-job token budget, Console workspace spend limit.
