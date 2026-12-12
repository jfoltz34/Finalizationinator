// Local mock of POST /v1/messages with SSE streaming (port 54322). Test-only: never reaches api.anthropic.com.
// Records every request (model, system, cache_control, headers) for assertions.
//
// Reply selection, in order:
//   1. the queue set by POST /__test/script  { steps: [...] }   (one step is consumed per request)
//   2. trigger words in the LAST user text:  PROPOSE_CHANGES -> tool_use propose_changes (docs/ path),
//      PROPOSE_DENIED -> propose_changes for netlify.toml (the server must still block it), READ_REPO -> read_repo_file,
//      INJECTED_TOOL -> propose_changes for .github/workflows/x.yml, ERROR_529 -> overloaded_error
//   3. last message is a tool_result -> a short text "Done." reply
//   4. otherwise a short text reply that echoes the first 60 chars of the prompt
// Step shapes: { text } | { blocks:[{type:'text',text}|{type:'tool_use',name,input}], stop_reason? } |
//   { propose:{files,message,rationale} } | { status, body, headers } | { streamError:true } | { truncate:true } (stream closes without a terminal event) | { chunkDelayMs, delayMs }
import crypto from "node:crypto";
import { readBody, sendJson, listen, isMain } from "./http-util.mjs";

export const ANTHROPIC_MOCK_PORT = 54322;
export const TEST_ANTHROPIC_KEY = "test-anthropic-key";
export const ALLOWED_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]; // L-4

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errBody = (type, message) => ({ type: "error", error: { type, message }, request_id: "req_mock" });

/** Error string if the real API would reject this request (formatting rules from the tool-use docs). */
export function validateRequest(b) {
  if (!b || typeof b !== "object") return "body must be JSON";
  if (!b.model || !b.max_tokens || !Array.isArray(b.messages) || !b.messages.length) return "model, max_tokens and messages are required";
  if (b.tool_choice && ["any", "tool"].includes(b.tool_choice.type)) return 'tool_choice: type "tool" and "any" are not supported for this model.';
  for (let k = 0; k < b.messages.length; k++) {
    const m = b.messages[k];
    if (m.role !== "user" || !Array.isArray(m.content)) continue;
    const results = m.content.filter((c) => c.type === "tool_result");
    if (!results.length) continue;
    const firstOther = m.content.findIndex((c) => c.type !== "tool_result");
    if (firstOther !== -1 && firstOther < m.content.map((c) => c.type).lastIndexOf("tool_result")) return "tool_result blocks must come first in the content array";
    const prev = b.messages[k - 1];
    const uses = prev?.role === "assistant" && Array.isArray(prev.content) ? prev.content.filter((c) => c.type === "tool_use") : [];
    const want = uses.map((u) => u.id).sort().join(","), got = results.map((r) => r.tool_use_id).sort().join(",");
    if (want !== got) return `tool_use ids were found without tool_result blocks immediately after: expected [${want}] got [${got}]`;
  }
  return null;
}

const lastUser = (b) => {
  const m = [...(b.messages ?? [])].reverse().find((x) => x.role === "user");
  if (!m) return { text: "", toolResult: false };
  if (typeof m.content === "string") return { text: m.content, toolResult: false };
  return { text: m.content.filter((c) => c.type === "text").map((c) => c.text).join("\n"), toolResult: m.content.some((c) => c.type === "tool_result") };
};

const tool = (name, input) => ({ type: "tool_use", id: `toolu_${crypto.randomBytes(6).toString("hex")}`, name, input });
const proposal = (path, content = "# Mock proposal\n\nCreated by the Anthropic mock.\n") => tool("propose_changes", { files: [{ path, content }], message: "docs: mock change", rationale: "Scripted by the Anthropic mock." });

function pickStep(state, body) {
  if (state.queue.length) return state.queue.shift();
  const { text, toolResult } = lastUser(body);
  if (text.includes("ERROR_529")) return { status: 529, body: errBody("overloaded_error", "Overloaded") };
  if (text.includes("PROPOSE_DENIED")) return { blocks: [proposal("netlify.toml", "[build]\n")] };
  if (text.includes("INJECTED_TOOL")) return { blocks: [proposal(".github/workflows/x.yml", "name: x\n")] };
  if (text.includes("PROPOSE_CHANGES")) return { blocks: [{ type: "text", text: "I will propose a change." }, proposal("docs/mock-proposal.md")] };
  if (text.includes("READ_REPO")) return { blocks: [tool("read_repo_file", { path: "docs/README.md" })] };
  if (toolResult) return { text: "Done. The tool result was received." };
  return { text: `Mock reply. You said: ${text.slice(0, 60)}` };
}

function toBlocks(step) {
  if (step.blocks) return step.blocks;
  if (step.propose) return [tool("propose_changes", step.propose)];
  return [{ type: "text", text: step.text ?? "" }];
}

const hashSystem = (system) => crypto.createHash("sha256").update(JSON.stringify(system ?? null)).digest("hex");

export async function startAnthropicMock({ port = Number(process.env.ANTHROPIC_MOCK_PORT ?? ANTHROPIC_MOCK_PORT), apiKey = TEST_ANTHROPIC_KEY } = {}) {
  const state = { queue: [], requests: [], cacheSeen: new Set() };
  const reset = () => { state.queue = []; state.requests = []; state.cacheSeen = new Set(); };

  const handler = async (req, res) => {
    const url = new URL(req.url, "http://x");
    const { json: body, invalid } = await readBody(req);
    if (url.pathname === "/__health") return sendJson(res, 200, { ok: true, mock: "anthropic" });
    if (url.pathname === "/__test/requests") return sendJson(res, 200, state.requests);
    if (url.pathname === "/__test/reset" && req.method === "POST") { reset(); return sendJson(res, 200, { ok: true }); }
    if (url.pathname === "/__test/script" && req.method === "POST") { state.queue.push(...(body?.steps ?? [])); return sendJson(res, 200, { queued: state.queue.length }); }
    if (url.pathname !== "/v1/messages" || req.method !== "POST") return sendJson(res, 404, errBody("not_found_error", "Not Found"));

    const hasCache = (s) => Array.isArray(s) && s.some((b) => b?.cache_control?.type === "ephemeral");
    const rec = {
      headers: { "anthropic-version": req.headers["anthropic-version"], "content-type": req.headers["content-type"], "x-api-key-ok": req.headers["x-api-key"] === apiKey },
      body, model: body?.model, stream: body?.stream === true, system: body?.system,
      systemHasCacheControl: hasCache(body?.system), toolNames: (body?.tools ?? []).map((t) => t.name),
    };
    state.requests.push(rec);

    if (req.headers["x-api-key"] !== apiKey) return sendJson(res, 401, errBody("authentication_error", "invalid x-api-key"));
    if (!req.headers["anthropic-version"]) return sendJson(res, 400, errBody("invalid_request_error", "anthropic-version header is required"));
    if (invalid) return sendJson(res, 400, errBody("invalid_request_error", "Could not parse JSON"));
    if (!ALLOWED_MODELS.includes(body?.model)) return sendJson(res, 404, errBody("not_found_error", `model: ${body?.model}`));
    const problem = validateRequest(body);
    if (problem) return sendJson(res, 400, errBody("invalid_request_error", problem));

    const step = pickStep(state, body);
    if (step.delayMs) await sleep(step.delayMs);
    if (step.status) return sendJson(res, step.status, step.body ?? errBody("api_error", "scripted error"), step.headers);

    const blocks = toBlocks(step);
    const stop_reason = step.stop_reason ?? (blocks.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn");
    // prompt-cache accounting: first sight of a cache_control system block = creation, later = read
    const sysHash = hashSystem(body.system);
    const sysTokens = Math.ceil(JSON.stringify(body.system ?? "").length / 4);
    const usage = { input_tokens: 10, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
    if (rec.systemHasCacheControl) { if (state.cacheSeen.has(sysHash)) usage.cache_read_input_tokens = sysTokens; else { state.cacheSeen.add(sysHash); usage.cache_creation_input_tokens = sysTokens; } }
    rec.usage = usage;
    rec.samplingParams = ["temperature", "top_p", "top_k"].filter((k) => k in (body ?? {})); // current models reject these; tests assert []

    const message = { id: `msg_${crypto.randomBytes(6).toString("hex")}`, type: "message", role: "assistant", model: body.model, content: blocks.map((b) => (b.type === "tool_use" && !b.id ? { ...b, id: tool(b.name, b.input).id } : b)), stop_reason, stop_sequence: null, usage };
    if (!rec.stream) return sendJson(res, 200, message, { "request-id": "req_mock" });

    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", "request-id": "req_mock" });
    const ev = (name, data) => res.write(`event: ${name}\ndata: ${JSON.stringify({ type: name, ...data })}\n\n`);
    ev("message_start", { message: { ...message, content: [], stop_reason: null, usage: { ...usage, output_tokens: 1 } } });
    ev("ping", {});
    for (let i = 0; i < message.content.length; i++) {
      const b = message.content[i];
      if (b.type === "text") {
        ev("content_block_start", { index: i, content_block: { type: "text", text: "" } });
        for (const piece of b.text.match(/\S+\s*/g) ?? []) { ev("content_block_delta", { index: i, delta: { type: "text_delta", text: piece } }); if (step.chunkDelayMs) await sleep(step.chunkDelayMs); }
      } else {
        ev("content_block_start", { index: i, content_block: { type: "tool_use", id: b.id, name: b.name, input: {} } });
        const j = JSON.stringify(b.input ?? {});
        for (let k = 0; k < j.length; k += 24) { ev("content_block_delta", { index: i, delta: { type: "input_json_delta", partial_json: j.slice(k, k + 24) } }); if (step.chunkDelayMs) await sleep(step.chunkDelayMs); }
      }
      ev("content_block_stop", { index: i });
      if (step.streamError && i === 0) { ev("error", { error: { type: "overloaded_error", message: "Overloaded" } }); return res.end(); }
    }
    if (step.truncate) return res.end(); // connection ends with no message_delta/message_stop (no terminal event)
    ev("message_delta", { delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: usage.output_tokens } });
    ev("message_stop", {});
    res.end();
  };

  const srv = await listen(handler, port);
  return { url: srv.url, port: srv.port, state, reset, close: srv.close, apiKey, script: (...steps) => state.queue.push(...steps) };
}

if (isMain(import.meta.url)) {
  const m = await startAnthropicMock();
  console.log(`[anthropic-mock] listening on ${m.url}`);
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => m.close().then(() => process.exit(0)));
}
