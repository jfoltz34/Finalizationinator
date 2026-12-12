// Local mock of POST /v1/messages (non-streaming). No network, no real key.
// Replays a script of responses AND validates the request shape the real API enforces
// (docs: handle-tool-calls "Important formatting requirements").
import http from "node:http";

export function startMock(script) {
  const requests = [];
  let i = 0;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const json = JSON.parse(body || "{}");
      requests.push({ headers: req.headers, body: json });
      const problem = validate(json);
      const step = script[i++];
      if (problem) return send(res, 400, { type: "error", error: { type: "invalid_request_error", message: problem }, request_id: "req_mock" });
      if (!step) return send(res, 500, { type: "error", error: { type: "api_error", message: "script exhausted" } });
      if (step.status) return send(res, step.status, step.body, step.headers);
      send(res, 200, step);
    });
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        requests,
        close: () => new Promise((r) => server.close(r)),
      }),
    ),
  );
}

function send(res, status, obj, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", "request-id": "req_mock", ...headers });
  res.end(JSON.stringify(obj));
}

// Returns an error string if the request would be rejected by the real API.
export function validate(b) {
  if (!b.model || !b.max_tokens || !Array.isArray(b.messages)) return "model, max_tokens and messages are required";
  if (b.tool_choice && ["any", "tool"].includes(b.tool_choice.type)) return 'tool_choice: type "tool" and "any" are not supported for this model.';
  for (let k = 0; k < b.messages.length; k++) {
    const m = b.messages[k];
    if (m.role !== "user" || !Array.isArray(m.content)) continue;
    const results = m.content.filter((c) => c.type === "tool_result");
    if (!results.length) continue;
    const firstText = m.content.findIndex((c) => c.type !== "tool_result");
    const lastResult = m.content.map((c) => c.type).lastIndexOf("tool_result");
    if (firstText !== -1 && firstText < lastResult) return "tool_result blocks must come first in the content array";
    const prev = b.messages[k - 1];
    const uses = prev && prev.role === "assistant" && Array.isArray(prev.content) ? prev.content.filter((c) => c.type === "tool_use") : [];
    const want = uses.map((u) => u.id).sort().join(",");
    const got = results.map((r) => r.tool_use_id).sort().join(",");
    if (want !== got) return `tool_use ids were found without tool_result blocks immediately after: expected [${want}] got [${got}]`;
  }
  return null;
}

export const msg = (content, stop_reason, extra = {}) => ({
  id: "msg_mock", type: "message", role: "assistant", model: "claude-opus-5-5",
  content, stop_reason, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 20 }, ...extra,
});
