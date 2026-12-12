import test from "node:test";
import assert from "node:assert/strict";
import { startMock, msg, validate } from "./mock-messages-server.mjs";
import { runAgent, makeTools, makeClient } from "./loop.mjs";

const FILES = { "data/rules/jp.json": '{"country":"JP","requirements":[]}', "docs/a.md": "# a" };
const text = (t) => ({ type: "text", text: t });
const use = (id, name, input) => ({ type: "tool_use", id, name, input });

async function setup(script, clientOpts) {
  const mock = await startMock(script);
  const proposals = new Map();
  const tools = makeTools({ files: FILES, proposals });
  const client = makeClient(mock.url, clientOpts);
  return { mock, proposals, tools, client };
}

test("tool_use then end_turn: runs tool, sends tool_result, finishes", async () => {
  const { mock, tools, client } = await setup([
    msg([text("Let me read it."), use("toolu_1", "read_file", { path: "data/rules/jp.json" })], "tool_use"),
    msg([text("JP pack has no requirements yet.")], "end_turn"),
  ]);
  const r = await runAgent({ client, system: "You are the regulatory agent.", userText: "Check JP", tools });
  assert.equal(r.stop, "end_turn");
  assert.equal(r.steps, 2);
  const second = mock.requests[1].body;
  assert.equal(second.messages.length, 3);
  assert.deepEqual(second.messages[2].content, [{ type: "tool_result", tool_use_id: "toolu_1", content: FILES["data/rules/jp.json"] }]);
  assert.deepEqual(second.messages[1].content[1].id, "toolu_1"); // assistant content echoed unchanged
  assert.equal(mock.requests[0].body.tool_choice.type, "auto");
  assert.ok(mock.requests[0].headers["anthropic-version"]);
  assert.equal(r.usage.output_tokens, 40);
  await mock.close();
});

test("parallel tool calls: all results in ONE user message", async () => {
  const { mock, tools, client } = await setup([
    msg([use("t1", "read_file", { path: "docs/a.md" }), use("t2", "read_file", { path: "data/rules/jp.json" })], "tool_use"),
    msg([text("done")], "end_turn"),
  ]);
  const r = await runAgent({ client, system: "s", userText: "go", tools });
  assert.equal(r.stop, "end_turn");
  const results = mock.requests[1].body.messages[2].content;
  assert.deepEqual(results.map((x) => x.tool_use_id), ["t1", "t2"]);
  await mock.close();
});

test("tool errors become is_error results (unknown tool, bad path, thrown error)", async () => {
  const { mock, tools, client } = await setup([
    msg([use("a", "nope", {}), use("b", "read_file", { path: "../.env" }), use("c", "read_file", { path: "docs/missing.md" })], "tool_use"),
    msg([text("ok")], "end_turn"),
  ]);
  await runAgent({ client, system: "s", userText: "go", tools });
  const results = mock.requests[1].body.messages[2].content;
  assert.ok(results.every((x) => x.is_error === true));
  assert.match(results[0].content, /Unknown tool/);
  assert.match(results[1].content, /Invalid path/);
  assert.match(results[2].content, /File not found/);
  await mock.close();
});

test("propose_change only records a pending proposal", async () => {
  const { mock, proposals, tools, client } = await setup([
    msg([use("p", "propose_change", { rationale: "add fact", files: [{ path: "data/rules/jp.json", content: "{}" }] })], "tool_use"),
    msg([text("Proposed.")], "end_turn"),
  ]);
  await runAgent({ client, system: "s", userText: "go", tools });
  assert.equal(proposals.size, 1);
  assert.equal([...proposals.values()][0].status, "pending");
  await mock.close();
});

test("step limit stops a runaway loop", async () => {
  const loopStep = () => msg([use("x" + Math.random(), "read_file", { path: "docs/a.md" })], "tool_use");
  const { mock, tools, client } = await setup([loopStep(), loopStep(), loopStep(), loopStep()]);
  const r = await runAgent({ client, system: "s", userText: "go", tools, maxSteps: 3 });
  assert.equal(r.stop, "max_steps");
  assert.equal(mock.requests.length, 3);
  await mock.close();
});

test("max_tokens with truncated tool_use is reported, tool is NOT run", async () => {
  const { mock, proposals, tools, client } = await setup([
    msg([use("p", "propose_change", { rationale: "half" })], "max_tokens"),
  ]);
  const r = await runAgent({ client, system: "s", userText: "go", tools });
  assert.equal(r.stop, "max_tokens");
  assert.equal(r.truncatedToolUse, true);
  assert.equal(proposals.size, 0);
  await mock.close();
});

test("refusal stops the loop without error", async () => {
  const { mock, tools, client } = await setup([msg([], "refusal", { stop_details: { type: "refusal", category: "cyber", explanation: null } })]);
  const r = await runAgent({ client, system: "s", userText: "go", tools });
  assert.equal(r.stop, "refusal");
  await mock.close();
});

test("SDK retries a 529 overloaded response and then succeeds", async () => {
  const { mock, tools, client } = await setup(
    [
      { status: 529, body: { type: "error", error: { type: "overloaded_error", message: "Overloaded" }, request_id: "req_x" }, headers: { "retry-after": "0" } },
      msg([text("hi")], "end_turn"),
    ],
    { maxRetries: 2 },
  );
  const r = await runAgent({ client, system: "s", userText: "go", tools });
  assert.equal(r.stop, "end_turn");
  assert.equal(mock.requests.length, 2);
  await mock.close();
});

test("mock enforces the real API's formatting rules (guard against loop bugs)", () => {
  const bad = {
    model: "m", max_tokens: 1,
    messages: [
      { role: "user", content: "q" },
      { role: "assistant", content: [use("t1", "read_file", {})] },
      { role: "user", content: [text("before"), { type: "tool_result", tool_use_id: "t1", content: "x" }] },
    ],
  };
  assert.match(validate(bad), /must come first/);
  bad.messages[2].content = [{ type: "tool_result", tool_use_id: "WRONG", content: "x" }];
  assert.match(validate(bad), /tool_use ids were found without tool_result/);
  assert.match(validate({ ...bad, tool_choice: { type: "any" } }), /not supported for this model/);
});
