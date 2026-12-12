Source: https://platform.claude.com/docs/en/build-with-claude/prompt-caching (also https://platform.claude.com/docs/en/about-claude/pricing)
Read on: 2026-12-12, through the official `claude-api` skill's `shared/prompt-caching.md` and model table (skill data cached 2026-11-03). The live page was not re-fetched in this session, so the per-model minimums and prices are marked [verify].

# Prompt caching for the Console

## How it works
- **Prefix match.** "Any change anywhere in the prefix invalidates everything after it." The cache key covers the exact bytes up to each `cache_control` breakpoint.
- **Render order:** `tools` → `system` → `messages`. A breakpoint on the last system block caches the tools and the system prompt together.
- **Markers:** `"cache_control": {"type": "ephemeral"}` (5-minute TTL, the default) or `{"type": "ephemeral", "ttl": "1h"}`. At most **4** breakpoints per request. A top-level `cache_control` on the request turns on automatic caching: it places a breakpoint on the last cacheable block and moves it forward as the conversation grows, using one of the 4 slots.
- **Minimum prefix:** 512 tokens on Claude Opus 5.5, Sonnet 5.5 and Haiku 5.5 **[verify]**. A shorter prefix silently doesn't cache (`cache_creation_input_tokens: 0`, no error).
- **Scope:** caches are per workspace on the Claude API and never shared across organizations. They are also per model, so an Opus agent and a Sonnet agent never share an entry.
- **TTL:** reading an entry refreshes its timer. Requests that start less than 5 minutes apart keep the default entry warm. The 1-hour TTL pays off only for gaps of 5–60 minutes.

## Prices (relative to base input)
| | Factor |
|---|---|
| Cache write, 5-minute TTL | 1.25× |
| Cache write, 1-hour TTL | 2× |
| Cache read | ~0.1× in general; **0.05× on Claude Opus 5.5 ($0.20/MTok) and Sonnet 5.5 ($0.10/MTok)** [verify] |

Break-even with the 5-minute TTL is two requests (1.25× + 0.1× < 2×).

## Checking that it works
- `usage.cache_creation_input_tokens` = tokens written; `usage.cache_read_input_tokens` = tokens read; `usage.input_tokens` = only the uncached remainder. Total prompt = the sum of all three.
- If reads stay at 0 across identical requests, something in the prefix is changing. Typical causes: a timestamp or UUID in the system prompt, JSON with unstable key order, a tool list that differs per user, or conditional system sections.

## What the Console does (netlify/functions/_lib/anthropic.mts, agent-chat.mts)
1. **One system text block with `cache_control: {type: "ephemeral"}`**: a fixed Console preamble, then the agent body, skills and knowledge from `agents.json`. It has no dates, ids or user data, so it is byte-identical for every request to the same agent. Agent prompts are 23–73 KB (about 6k–19k tokens; the build logs them), far above the minimum.
2. **The tool list is constant** (`TOOL_DEFS`, same order for every agent and user), so it sits inside the cached prefix.
3. **Top-level automatic caching** (`cache_control` on the request) covers the growing conversation inside a tool loop and across turns.
4. `done.usage` reports `cacheReadInputTokens` and `cacheCreationInputTokens`. Test `tests/chat/chat.test.mjs` checks that the second identical request reads the cache (A6 mock accounting).
5. Don't add per-request text (time, request id, user name) to the system block. Put it in a user message if it's ever needed.
