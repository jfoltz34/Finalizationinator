# Example 01: the tool-use loop

**Goal:** the server-side loop that runs a Console agent: call Claude with tools, run the client tools it asks for, send the results back, and stop safely. Built with the official SDK against a local mock of the Messages API, so no key or network is needed.

**Files:** `loop.mjs` (`runAgent`, `makeTools`, `makeClient`), `mock-messages-server.mjs` (mock `/v1/messages` that **enforces the real formatting rules**: every `tool_use` answered, results first, in one message), and `loop.test.mjs`.

**What the tests prove** ([docs/01](../../docs/01-messages-api-and-errors.md), [03](../../docs/03-tool-use.md)):
1. `tool_use` → run tool → `tool_result` → `end_turn`.
2. Parallel tool calls → all results in **one** user message.
3. Tool failures (unknown tool, denied path, thrown error) → `is_error` results, with no stack traces.
4. `propose_change` only records a pending proposal; nothing is committed.
5. A step limit stops a runaway loop.
6. `max_tokens` with a truncated `tool_use` is reported and the tool is **not** run.
7. `refusal` stops the loop cleanly.
8. The SDK retries a 529 `overloaded_error` and then succeeds.
9. The mock rejects malformed tool-result messages, which guards the loop itself.

**Run:** `npm install && npm test` (uses `@anthropic-ai/sdk`; the dummy key `sk-ant-DUMMY-not-a-real-key` only reaches the local mock).

**Verified:** `# pass 9`, `# fail 0` (Node 22.23.5; re-run by the orchestrator 2026-12-12).
