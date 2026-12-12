// Minimal, dependency-free SSE parser + Claude stream folder.
// Server-only (Netlify Function). The browser gets OUR re-emitted text, never the raw Claude stream.

/** Async generator: bytes (Uint8Array/Buffer chunks, any split points) -> { event, data } records. */
export async function* parseSSE(chunks) {
  const decoder = new TextDecoder("utf-8"); // stateful: safe across split multibyte characters
  let buf = "";
  let event = "message";
  let dataLines = [];
  const flush = () => {
    if (dataLines.length) {
      const rec = { event, data: dataLines.join("\n") };
      event = "message";
      dataLines = [];
      return rec;
    }
    event = "message";
    return null;
  };
  for await (const chunk of chunks) {
    buf += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.search(/\r\n|\n|\r/)) !== -1) {
      // A lone trailing \r might be half of \r\n: wait for more input.
      if (buf[nl] === "\r" && nl === buf.length - 1) break;
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + (buf.startsWith("\r\n", nl) ? 2 : 1));
      if (line === "") {
        const rec = flush();
        if (rec) yield rec;
      } else if (line.startsWith(":")) {
        // comment / keep-alive: ignore
      } else {
        const c = line.indexOf(":");
        const field = c === -1 ? line : line.slice(0, c);
        let value = c === -1 ? "" : line.slice(c + 1);
        if (value.startsWith(" ")) value = value.slice(1);
        if (field === "event") event = value;
        else if (field === "data") dataLines.push(value);
        // id / retry: not used by the Messages API
      }
    }
  }
  // End of stream: per the HTML SSE spec, an event that was not closed by a blank line is
  // discarded ("the incomplete event is not dispatched"). The official SDK does the same, so a
  // connection cut mid-event surfaces as "Stream ended before message_stop", never as a success.
}

export class StreamError extends Error {
  constructor(error, partial) {
    super(`${error?.type ?? "error"}: ${error?.message ?? ""}`);
    this.name = "StreamError";
    this.errorType = error?.type;
    this.partial = partial; // what we had so far (text so far; tool_use/thinking cannot be resumed)
  }
}

/**
 * Folds a Claude event stream into a final message while calling onText for each text delta.
 * Unknown event types and unknown delta types are ignored (docs: new types may be added).
 * Throws StreamError on an `error` event (HTTP status was already 200).
 */
export async function foldClaudeStream(records, { onText } = {}) {
  const msg = { id: null, model: null, role: "assistant", content: [], stop_reason: null, stop_sequence: null, usage: {} };
  const partialJson = new Map();
  for await (const { event, data } of records) {
    let ev;
    try { ev = JSON.parse(data); } catch { throw new Error(`Malformed SSE data for event ${event}`); }
    switch (ev.type) {
      case "message_start":
        Object.assign(msg, { id: ev.message.id, model: ev.message.model, role: ev.message.role });
        msg.usage = { ...ev.message.usage };
        break;
      case "content_block_start":
        msg.content[ev.index] = { ...ev.content_block };
        if (ev.content_block.type === "tool_use") partialJson.set(ev.index, "");
        break;
      case "content_block_delta": {
        const b = msg.content[ev.index];
        const d = ev.delta;
        if (!b) break;
        if (d.type === "text_delta") { b.text += d.text; onText?.(d.text); }
        else if (d.type === "input_json_delta") partialJson.set(ev.index, (partialJson.get(ev.index) ?? "") + d.partial_json);
        else if (d.type === "thinking_delta") b.thinking = (b.thinking ?? "") + d.thinking;
        else if (d.type === "signature_delta") b.signature = d.signature;
        break;
      }
      case "content_block_stop": {
        if (partialJson.has(ev.index)) {
          const raw = partialJson.get(ev.index);
          // Empty string means "no arguments" (docs: final input is always an object).
          try { msg.content[ev.index].input = raw === "" ? {} : JSON.parse(raw); }
          catch { // caller must treat as INVALID_JSON and never run the tool
            delete msg.content[ev.index].input; // drop the placeholder {} from content_block_start
            msg.content[ev.index].input_invalid = raw;
          }
          partialJson.delete(ev.index);
        }
        break;
      }
      case "message_delta":
        msg.stop_reason = ev.delta.stop_reason ?? msg.stop_reason;
        msg.stop_sequence = ev.delta.stop_sequence ?? msg.stop_sequence;
        Object.assign(msg.usage, ev.usage); // usage in message_delta is CUMULATIVE: overwrite, don't add
        break;
      case "message_stop":
        return msg;
      case "error":
        throw new StreamError(ev.error, msg);
      case "ping":
      default:
        break;
    }
  }
  throw new Error("Stream ended before message_stop"); // dropped connection
}
