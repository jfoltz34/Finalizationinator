// POST /api/agents/:name/chat (console, streaming) — docs/13 v2 §4.4, docs/07 SEC-AI-01..06.
//
// Order (§2.3): method → Content-Type/Origin → config → per-IP authfail → requireConsole → chat rate limit →
// agent name → body (256 KB cap, schema) → Anthropic config (503 config_error) → audit chat_start → stream.
// Errors before the stream starts are JSON (§2.4). After that every message is an SSE event, ending in exactly
// one terminal event: `done` or `error`.
//
// The loop: one streamed Messages API call per iteration. Text deltas are relayed as `text` events; tool calls
// run server-side (_lib/tools.mts) and are reported as `tool_use` / `proposal` events with server-made summaries.
// At most MAX_TOOL_ITERATIONS tool rounds, then stopReason "tool_limit". Assistant content (thinking blocks
// included) is passed back unchanged within the request. The browser never sees Claude's raw stream.
import type { Config, Context } from "@netlify/functions";
import bundle from "./_generated/agents.json" with { type: "json" };
import { HttpError } from "./_lib/auth.mts";
import { AGENT_NAME_RE, consoleGate, deadlineSignal, errorResponse, readJson, requestIdOf, sseEvent, SSE_HEADERS } from "./_lib/http.mts";
import { modelIdFor } from "./_lib/models.mts";
import { addUsage, anthropicConfig, streamMessage, systemBlocks, UpstreamError, type ContentBlock, type MessageParam } from "./_lib/anthropic.mts";
import { runTool, TOOL_DEFS, TOOL_NAMES, toolErrorCode } from "./_lib/tools.mts";
import { tryAudit } from "./_lib/audit.mts";

const ROUTE = "/api/agents/:name/chat";
export const BODY_CAP_BYTES = 256 * 1024;
export const MAX_MESSAGES = 40;
export const MAX_CONTENT_CHARS = 20_000;
export const MAX_TOOL_ITERATIONS = 4;          // SEC-AI-06, L-9
// Bounded output per Claude call (SEC-RL-03). Adaptive thinking counts against max_tokens, so leave headroom (R4 finding 7).
export const MAX_TOKENS_PER_CALL = 8192;
// Wall clock (R4 finding 1, Rowan decision): t0 is taken at handler entry and the whole stream stops at
// FUNCTION_TIME_LIMIT_MS (default 26000 [verify the Free-plan limit]) − 1500 ms − time already spent on the gate.
// Longer work → jobs (docs/08). A stream cut by the platform without done/error = upstream_timeout in the UI.
const PING_MS = 10_000;

type BundleAgent = (typeof bundle.agents)[number];
const AGENTS = new Map<string, BundleAgent>(bundle.agents.map((a) => [a.name, a]));

/**
 * docs/13 v2 §4.4 request schema (SEC-AI-05). Returns Claude messages with text only.
 * - top level: exactly { messages }; 1-40 items; role user|assistant; first and last user (after dropping empties)
 * - content: a string of 1-20 000 chars, or an array of which only {type:"text", text} blocks are kept
 *   (tool_use, tool_result, image, … are dropped); a message left empty is dropped.
 */
export function parseChatBody(body: unknown): MessageParam[] {
  const bad = () => new HttpError(400, "invalid_request");
  if (!body || typeof body !== "object" || Array.isArray(body)) throw bad();
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "messages") throw bad();
  const raw = (body as { messages: unknown }).messages;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_MESSAGES) throw bad();
  const out: MessageParam[] = [];
  for (const m of raw) {
    if (!m || typeof m !== "object") throw bad();
    const { role, content } = m as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") throw bad();
    let text: string;
    if (typeof content === "string") text = content;
    else if (Array.isArray(content)) {
      text = content
        .filter((b): b is { type: "text"; text: string } => !!b && typeof b === "object" && (b as any).type === "text" && typeof (b as any).text === "string")
        .map((b) => b.text)
        .join("\n");
    } else throw bad();
    if (text.length > MAX_CONTENT_CHARS) throw bad();
    if (text.trim().length === 0) continue; // empty after dropping non-text blocks
    out.push({ role, content: text });
  }
  if (out.length === 0 || out[0].role !== "user" || out[out.length - 1].role !== "user") throw bad();
  return out;
}

/** "stop_reason" from Claude → docs/13 stopReason. */
function mapStop(r: string | null): "end_turn" | "max_tokens" | "refusal" {
  if (r === "max_tokens" || r === "model_context_window_exceeded") return "max_tokens";
  if (r === "refusal") return "refusal";
  return "end_turn"; // end_turn, stop_sequence, pause_turn (no server tools here)
}

export default async (req: Request, context: Context): Promise<Response> => {
  const t0 = Date.now();
  const requestId = requestIdOf(context);
  let caller, agent: BundleAgent | undefined, messages: MessageParam[], cfg, model: string;
  try {
    caller = await consoleGate(req, context, { route: ROUTE, methods: ["POST"], kind: "chat" });
    const name = context?.params?.name ?? "";
    agent = AGENT_NAME_RE.test(name) && name.length <= 64 ? AGENTS.get(name) : undefined;
    if (!agent) throw new HttpError(404, "agent_not_found");
    messages = parseChatBody(await readJson(req, BODY_CAP_BYTES));
    cfg = await anthropicConfig(requestId);
    model = modelIdFor(agent.model); // L-4: the bundle's modelId is not trusted on its own; D5-4: inside the try
  } catch (err) {
    return errorResponse(err, requestId);
  }

  await tryAudit({ type: "chat_start", requestId, route: ROUTE, actor: caller.actor, data: { agent: agent.name, model: agent.model } });

  const enc = new TextEncoder();
  const cancelled = new AbortController();
  const signal = AbortSignal.any([req.signal, deadlineSignal(t0), cancelled.signal]);
  const agentDef = agent;
  const actor = caller.actor;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const write = (s: string) => { if (!open) return; try { controller.enqueue(enc.encode(s)); } catch { open = false; } };
      const send = (type: string, data: unknown) => write(sseEvent(type, data));
      const ping = setInterval(() => write(": ping\n\n"), PING_MS);
      const usage = { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 };
      const convo: MessageParam[] = [...messages];
      const system = systemBlocks(agentDef.prompt);
      let terminal: { type: "done"; stopReason: string } | { type: "error"; code: string } | null = null;

      try {
        for (let iteration = 0; ; iteration++) {
          const msg = await streamMessage(cfg, {
            model,
            max_tokens: MAX_TOKENS_PER_CALL,
            system,
            messages: convo,
            tools: TOOL_DEFS as unknown as unknown[],
            tool_choice: { type: "auto" },          // forced any/tool is a 400 on current models
            output_config: { effort: "medium" },     // bounded latency for chat; jobs may choose differently
            cache_control: { type: "ephemeral" },    // automatic caching of the growing conversation tail
          }, signal, (delta) => send("text", { delta }));
          addUsage(usage, msg.usage);

          if (msg.stop_reason !== "tool_use") { terminal = { type: "done", stopReason: mapStop(msg.stop_reason) }; break; }
          if (iteration >= MAX_TOOL_ITERATIONS) { terminal = { type: "done", stopReason: "tool_limit" }; break; }

          const calls = msg.content.filter((b) => b.type === "tool_use");
          if (calls.length === 0 || calls.some((c) => !("input" in c) || (c as any).input_invalid)) {
            terminal = { type: "error", code: "upstream_error" }; // malformed tool call: never run it
            break;
          }
          convo.push({ role: "assistant", content: msg.content }); // unchanged (ids, thinking blocks)
          const results: ContentBlock[] = [];
          for (const call of calls) { // sequential: proposals must not race each other
            const name = String(call.name);
            const outcome = await runTool(name, call.input, { agent: agentDef.name, actor, requestId, source: "chat", jobId: null, signal });
            send("tool_use", { name: (TOOL_NAMES as readonly string[]).includes(name) ? name : "unknown_tool", summary: outcome.summary, ok: outcome.ok, ...(outcome.ok ? {} : { error: toolErrorCode(outcome) }) });
            if (outcome.proposal) send("proposal", outcome.proposal);
            results.push({ type: "tool_result", tool_use_id: call.id, content: outcome.content, ...(outcome.ok ? {} : { is_error: true }) });
          }
          convo.push({ role: "user", content: results }); // tool_result blocks only, all in one message
        }
      } catch (e) {
        const code = e instanceof UpstreamError ? e.code : "internal";
        terminal = code === "aborted" ? null : { type: "error", code };
        if (code === "internal") console.error(JSON.stringify({ level: "error", evt: "chat.internal", requestId, name: (e as Error)?.name ?? "unknown" }));
      } finally {
        clearInterval(ping);
        if (terminal?.type === "done") send("done", { stopReason: terminal.stopReason, usage, requestId });
        else if (terminal?.type === "error") send("error", { error: terminal.code, requestId });
        // Usage only; never prompt or reply text.
        console.log(JSON.stringify({ level: "info", evt: "chat.end", requestId, agent: agentDef.name, model, outcome: terminal?.type ?? "client_abort", usage }));
        open = false;
        try { controller.close(); } catch { /* already closed */ }
      }
    },
    cancel() { cancelled.abort(); },
  });

  const headers = new Headers(SSE_HEADERS);
  headers.set("X-Request-Id", requestId);
  return new Response(stream, { status: 200, headers });
};

export const config: Config = { path: "/api/agents/:name/chat" };
