import { test } from "node:test";
import assert from "node:assert/strict";
import handler, { config } from "./job-step.mts";

// Stub the Netlify global that the runtime normally provides.
function stubEnv(vars) {
  globalThis.Netlify = {
    env: {
      get: (k) => vars[k],
      has: (k) => k in vars,
      set: () => {}, delete: () => {}, toObject: () => ({ ...vars }),
    },
  };
}
const ctx = (over = {}) => ({
  requestId: "req-123",
  params: { id: "job-42" },
  url: new URL("https://qa.example.test/api/jobs/job-42/step"),
  deploy: { context: "production", id: "d1", published: true },
  ...over,
});
const post = (body, headers = {}) =>
  new Request("https://qa.example.test/api/jobs/job-42/step", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

test("config declares path and method", () => {
  assert.equal(config.path, "/api/jobs/:id/step");
  assert.equal(config.method, "POST");
});

test("happy path returns params, deploy context, no-store", async () => {
  stubEnv({ ANTHROPIC_API_KEY: "sk-ant-DUMMY-not-real" });
  const res = await handler(post({ maxTokens: 500 }), ctx());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const j = await res.json();
  assert.deepEqual(j, { jobId: "job-42", deployContext: "production", step: "accepted", requestId: "req-123" });
});

test("secret value is never in the response", async () => {
  stubEnv({ ANTHROPIC_API_KEY: "sk-ant-DUMMY-not-real" });
  const res = await handler(post({ maxTokens: 500 }), ctx());
  assert.ok(!(await res.text()).includes("sk-ant-"));
});

test("cross-origin is rejected", async () => {
  stubEnv({ ANTHROPIC_API_KEY: "x" });
  const res = await handler(post({ maxTokens: 1 }, { origin: "https://evil.test" }), ctx());
  assert.equal(res.status, 403);
});

test("non-JSON content type is 415", async () => {
  stubEnv({ ANTHROPIC_API_KEY: "x" });
  const req = new Request("https://qa.example.test/x", { method: "POST", headers: { "content-type": "text/plain" }, body: "hi" });
  assert.equal((await handler(req, ctx())).status, 415);
});

test("missing env var gives 503 without leaking names or values", async () => {
  stubEnv({});
  const res = await handler(post({ maxTokens: 1 }), ctx());
  assert.equal(res.status, 503);
  assert.ok(!(await res.text()).includes("ANTHROPIC"));
});

test("unbounded maxTokens is rejected", async () => {
  stubEnv({ ANTHROPIC_API_KEY: "x" });
  assert.equal((await handler(post({ maxTokens: 999999 }), ctx())).status, 400);
});
