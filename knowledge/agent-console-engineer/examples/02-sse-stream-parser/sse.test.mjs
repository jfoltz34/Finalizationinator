import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { parseSSE, foldClaudeStream, StreamError } from "./sse.mjs";
import { makeClient } from "../01-tool-use-loop/loop.mjs";

const read = (f) => fs.readFileSync(new URL(f, import.meta.url));
const FIX = read("./fixture-tool-use.sse");

async function* chunked(buf, size) {
  for (let i = 0; i < buf.length; i += size) yield buf.subarray(i, i + size);
}

test("fixture: text deltas, tool_use input, stop_reason, cumulative usage", async () => {
  const texts = [];
  const m = await foldClaudeStream(parseSSE(chunked(FIX, 4096)), { onText: (t) => texts.push(t) });
  assert.equal(texts.join(""), "Okay, let's check the weather for San Francisco, CA:");
  assert.equal(m.stop_reason, "tool_use");
  assert.equal(m.content[0].text, texts.join(""));
  assert.deepEqual(m.content[1], { type: "tool_use", id: "toolu_01T1x1fJ34qAmk2tNTrN7Up6", name: "get_weather", input: { location: "San Francisco, CA" } });
  assert.equal(m.usage.output_tokens, 89); // overwritten by message_delta, not 2 + 89
  assert.equal(m.usage.input_tokens, 472);
});

test("result is identical for every chunk size (incl. 1 byte splits)", async () => {
  const want = await foldClaudeStream(parseSSE(chunked(FIX, 1 << 20)));
  for (const size of [1, 2, 3, 7, 64, 1000]) {
    const got = await foldClaudeStream(parseSSE(chunked(FIX, size)));
    assert.deepEqual(got, want, `chunk size ${size}`);
  }
});

test("multibyte characters split across chunks survive", async () => {
  const sse = 'event: x\ndata: {"type":"ping","t":"日本語 ✓"}\n\n';
  const buf = Buffer.from(sse);
  const out = [];
  for await (const r of parseSSE(chunked(buf, 1))) out.push(JSON.parse(r.data).t);
  assert.deepEqual(out, ["日本語 ✓"]);
});

test("CRLF, comments, multi-line data; an unterminated final event is discarded (SSE spec)", async () => {
  const sse = ": keep-alive\r\nevent: a\r\ndata: one\r\ndata: two\r\n\r\nevent: b\r\ndata: last";
  const out = [];
  for await (const r of parseSSE(chunked(Buffer.from(sse), 3))) out.push(r);
  assert.deepEqual(out, [{ event: "a", data: "one\ntwo" }]);
});

test("unknown events/deltas are ignored (forward compatible)", async () => {
  const sse = [
    'event: message_start\ndata: {"type":"message_start","message":{"id":"m","model":"x","role":"assistant","usage":{"input_tokens":1,"output_tokens":1}}}\n\n',
    'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
    'event: future_thing\ndata: {"type":"future_thing","x":1}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"citations_delta","citation":{}}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"ok"}}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":3}}\n\n',
    'event: message_stop\ndata: {"type":"message_stop"}\n\n',
  ].join("");
  const m = await foldClaudeStream(parseSSE(chunked(Buffer.from(sse), 50)));
  assert.equal(m.content[0].text, "ok");
  assert.equal(m.stop_reason, "end_turn");
});

test("mid-stream error event throws StreamError carrying the partial text", async () => {
  await assert.rejects(
    foldClaudeStream(parseSSE(chunked(read("./fixture-error.sse"), 10))),
    (e) => e instanceof StreamError && e.errorType === "overloaded_error" && e.partial.content[0].text === "Partial",
  );
});

test("a stream cut before message_stop is an error, not a silent success", async () => {
  const cut = FIX.subarray(0, FIX.indexOf("event: message_delta"));
  await assert.rejects(foldClaudeStream(parseSSE(chunked(cut, 100))), /before message_stop/);
});

test("invalid tool JSON is flagged, not parsed leniently", async () => {
  const sse = [
    'event: message_start\ndata: {"type":"message_start","message":{"id":"m","model":"x","role":"assistant","usage":{}}}\n\n',
    'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"t","name":"n","input":{}}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{\\"a\\": 1"}}\n\n',
    'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"max_tokens"},"usage":{"output_tokens":5}}\n\n',
    'event: message_stop\ndata: {"type":"message_stop"}\n\n',
  ].join("");
  const m = await foldClaudeStream(parseSSE(chunked(Buffer.from(sse), 9)));
  assert.equal(m.content[0].input, undefined);
  assert.equal(m.content[0].input_invalid, '{"a": 1');
  assert.equal(m.stop_reason, "max_tokens");
});

test("cross-check: official SDK stream helper agrees with our folder on the same bytes", async () => {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "content-type": "text/event-stream", "request-id": "req_mock" });
      res.end(FIX);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const client = makeClient(`http://127.0.0.1:${server.address().port}`);
  const sdkFinal = await client.messages
    .stream({ model: "claude-opus-5-5", max_tokens: 100, messages: [{ role: "user", content: "hi" }] })
    .finalMessage();
  const ours = await foldClaudeStream(parseSSE(chunked(FIX, 17)));
  assert.equal(sdkFinal.stop_reason, ours.stop_reason);
  assert.deepEqual(sdkFinal.content[1].input, ours.content[1].input);
  assert.equal(sdkFinal.content[0].text, ours.content[0].text);
  await new Promise((r) => server.close(r));
});
