import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { memoryStore } from "./memory-store.mjs";
import { makeStepHandler } from "./step-handler.mjs";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const ajv = new Ajv2020({ strict: true });
addFormats(ajv, ["date-time"]);
const okSchema = ajv.compile(load("./schemas/step-response.schema.json"));
const errSchema = ajv.compile(load("./schemas/error.schema.json"));
const reqSchema = ajv.compile(load("./schemas/step-request.schema.json"));

const ORIGIN = "https://qa.example.netlify.app";
const JOB = "job_01JF0000000000000000000000";
const ctx = { requestId: "01TESTREQ", url: new URL(`${ORIGIN}/api/jobs/${JOB}/step`), params: { id: JOB } };

async function setup({ job = {}, runStep } = {}) {
  const store = memoryStore();
  await store.setJSON(`jobs/${JOB}`, { id: JOB, agent: "regulatory-affairs-specialist", status: "running", step: 0, events: [], tokenBudget: 200000, tokensUsed: 0, ...job });
  const handler = makeStepHandler({
    store,
    requireSession: async (req) => req.headers.get("cookie") === "session=valid-dummy",
    runStep: runStep ?? (async () => ({ status: "running", tokens: 1200, events: [{ type: "text", text: "Reading data/rules/jp.json" }] })),
  });
  return { store, handler };
}
const post = (body, headers = {}) => new Request(ctx.url, {
  method: "POST",
  headers: { origin: ORIGIN, "content-type": "application/json", cookie: "session=valid-dummy", ...headers },
  body: typeof body === "string" ? body : JSON.stringify(body),
});
async function expectError(res, status, code) {
  assert.equal(res.status, status);
  const j = await res.json();
  assert.equal(errSchema(j), true, JSON.stringify(errSchema.errors));
  assert.equal(j.error.code, code);
  assert.equal(j.error.requestId, ctx.requestId);
  return j;
}

test("request fixtures match the request schema", () => {
  assert.equal(reqSchema(load("./fixtures/step-request.json")), true);
  assert.equal(reqSchema({ expectStep: -1 }), false);
  assert.equal(reqSchema({ expectStep: 0, extra: 1 }), false);
});

test("response fixtures match the response and error schemas", () => {
  assert.equal(okSchema(load("./fixtures/step-200-running.json")), true, JSON.stringify(okSchema.errors));
  assert.equal(okSchema(load("./fixtures/step-200-proposal.json")), true, JSON.stringify(okSchema.errors));
  assert.equal(errSchema(load("./fixtures/step-409-busy.json")), true, JSON.stringify(errSchema.errors));
  // contract rules enforced by the schema
  assert.equal(okSchema({ ...load("./fixtures/step-200-proposal.json"), proposalId: undefined }), false, "waiting_approval needs proposalId");
  assert.equal(okSchema({ ...load("./fixtures/step-200-running.json"), done: true }), false, "running means done=false");
});

test("200: one step runs, response matches schema, job saved", async () => {
  const { store, handler } = await setup();
  const res = await handler(post({ expectStep: 0 }), ctx);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/json");
  const j = await res.json();
  assert.equal(okSchema(j), true, JSON.stringify(okSchema.errors));
  assert.deepEqual([j.step, j.status, j.done], [1, "running", false]);
  const saved = (await store.getWithMetadata(`jobs/${JOB}`, { type: "json" })).data;
  assert.equal(saved.step, 1);
  assert.equal(await store.getWithMetadata(`locks/${JOB}`), null, "lock released");
});

test("a retried request with the old expectStep does not run the step twice", async () => {
  let calls = 0;
  const { handler } = await setup({ runStep: async () => (calls++, { status: "running", tokens: 10, events: [] }) });
  assert.equal((await handler(post({ expectStep: 0 }), ctx)).status, 200);
  const j = await expectError(await handler(post({ expectStep: 0 }), ctx), 409, "step_mismatch");
  assert.equal(j.error.currentStep, 1);
  assert.equal(calls, 1);
});

test("a step that finished between the pre-check and the lock is caught under the lock (no second model call)", async () => {
  let calls = 0;
  const { store, handler } = await setup({ runStep: async () => (calls++, { status: "running", tokens: 10, events: [] }) });
  // Simulate another tab: it completes step 0 and releases its lock just before this request takes the lock.
  const setJSON = store.setJSON.bind(store);
  let raced = false;
  store.setJSON = async (key, value, opts) => {
    if (key === `locks/${JOB}` && !raced) {
      raced = true;
      const cur = await store.getWithMetadata(`jobs/${JOB}`, { type: "json" });
      await setJSON(`jobs/${JOB}`, { ...cur.data, step: 1 }, { onlyIfMatch: cur.etag });
    }
    return setJSON(key, value, opts);
  };
  const j = await expectError(await handler(post({ expectStep: 0 }), ctx), 409, "step_mismatch");
  assert.equal(j.error.currentStep, 1);
  assert.equal(calls, 0, "the model (and its tools) never ran");
  assert.equal(await store.getWithMetadata(`locks/${JOB}`), null, "our lock released");
});

test("a step never deletes a lock it does not own", async () => {
  const { store, handler } = await setup({ runStep: async () => {
    // our lock expires mid-step and another tab takes it over
    const held = await store.getWithMetadata(`locks/${JOB}`, { type: "json" });
    await store.setJSON(`locks/${JOB}`, { until: Date.now() + 60_000, rid: "other", owner: "other" }, { onlyIfMatch: held.etag });
    return { status: "running", tokens: 1, events: [] };
  } });
  await handler(post({ expectStep: 0 }), ctx);
  const lock = await store.getWithMetadata(`locks/${JOB}`, { type: "json" });
  assert.equal(lock?.data?.owner, "other");
});

test("409 job_busy with Retry-After while another tab holds the lock", async () => {
  const { store, handler } = await setup();
  await store.setJSON(`locks/${JOB}`, { until: Date.now() + 30_000, rid: "other" }, { onlyIfNew: true });
  const res = await handler(post({ expectStep: 0 }), ctx);
  const j = await expectError(res, 409, "job_busy");
  assert.equal(j.error.retryable, true);
  assert.ok(Number(res.headers.get("retry-after")) >= 1);
});

test("an expired lock (crashed step) is taken over", async () => {
  const { store, handler } = await setup();
  await store.setJSON(`locks/${JOB}`, { until: Date.now() - 1, rid: "crashed" }, { onlyIfNew: true });
  assert.equal((await handler(post({ expectStep: 0 }), ctx)).status, 200);
});

test("proposal ends the loop: waiting_approval, done=true, proposalId", async () => {
  const { handler } = await setup({ runStep: async () => ({ status: "waiting_approval", tokens: 5, proposalId: "prp_01JF0000000000000000000000", events: [{ type: "proposal", text: "1 file" }] }) });
  const j = await (await handler(post({ expectStep: 0 }), ctx)).json();
  assert.equal(okSchema(j), true, JSON.stringify(okSchema.errors));
  assert.equal(j.done, true);
});

test("step budget: the 20th step ends the job", async () => {
  const { handler } = await setup({ job: { step: 19 } });
  const j = await (await handler(post({ expectStep: 19 }), ctx)).json();
  assert.deepEqual([j.step, j.status, j.done, j.budget.stepsLeft], [20, "failed", true, 0]);
});

test("error model: origin, session, media type, body, unknown job, finished job, upstream", async () => {
  const { handler } = await setup();
  await expectError(await handler(post({ expectStep: 0 }, { origin: "https://evil.example" }), ctx), 403, "forbidden_origin");
  await expectError(await handler(post({ expectStep: 0 }, { cookie: "" }), ctx), 401, "unauthenticated");
  await expectError(await handler(post({ expectStep: 0 }, { "content-type": "text/plain" }), ctx), 415, "unsupported_media_type");
  await expectError(await handler(post("{not json"), ctx), 400, "invalid_request");
  await expectError(await handler(post({ step: 0 }), ctx), 400, "invalid_request");
  await expectError(await handler(post({ expectStep: 0 }), { ...ctx, params: { id: "job_01JF0000000000000000000001" } }), 404, "job_not_found");
  const fin = await setup({ job: { status: "cancelled" } });
  await expectError(await fin.handler(post({ expectStep: 0 }), ctx), 409, "job_finished");
  const up = await setup({ runStep: async () => { throw new Error("529 overloaded"); } });
  const j = await expectError(await up.handler(post({ expectStep: 0 }), ctx), 502, "upstream_error");
  assert.ok(!JSON.stringify(j).includes("529 overloaded"), "upstream detail never leaks");
  const slow = await setup({ runStep: async () => { throw new DOMException("t", "TimeoutError"); } });
  await expectError(await slow.handler(post({ expectStep: 0 }), ctx), 504, "upstream_timeout");
});
