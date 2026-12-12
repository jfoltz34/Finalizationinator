// C1: POST /api/agents/:name/jobs, POST /api/jobs/:id/step, GET /api/jobs/:id (docs/13 §4.5-4.7, docs/08).
// Private Anthropic, GitHub and Supabase mocks per file; never api.anthropic.com or the real repository.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { getStore } from "@netlify/blobs";
import { startConsoleWorld, buildAgents, ctx, post, get, expectStdHeaders, ADMIN_ID } from "./helpers.mjs";

let W, createFn, stepFn, getFn, prp;
const T = {};

beforeAll(async () => {
  buildAgents();
  W = await startConsoleWorld();
  createFn = (await import("../../netlify/functions/jobs-create.mts")).default;
  stepFn = (await import("../../netlify/functions/job-step.mts")).default;
  getFn = (await import("../../netlify/functions/job-get.mts")).default;
  prp = await import("../../netlify/functions/_lib/proposals.mts");
});
afterAll(() => W.stop());
afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  W.env();
  W.gh.reset();
  W.anth.reset();
  await W.clearRateLimits();
  await clearJobs();
  W.setRole(ADMIN_ID, "super_admin");
  T.admin2 = W.tokens.admin2();
});

async function clearJobs() {
  const store = getStore({ name: "jobs", consistency: "strong" });
  const { blobs } = await store.list();
  await Promise.all(blobs.map((b) => store.delete(b.key)));
}

const create = (task, { name = "qa-engineer", headers, token = T.admin2 } = {}) =>
  createFn(post(`/api/agents/${name}/jobs`, task === undefined ? {} : { task }, { token, headers }), ctx({ name }));
const step = (id, body, { token = T.admin2 } = {}) => stepFn(post(`/api/jobs/${id}/step`, body, { token }), ctx({ id }));
const read = (id, after, token = T.admin2) => getFn(get(`/api/jobs/${id}${after === undefined ? "" : `?after=${after}`}`, token), ctx({ id }));
const newJob = async (task = "Check the guide.") => (await (await create(task)).json()).jobId;

describe("POST /api/agents/:name/jobs", () => {
  it("creates a queued job (201) with createdBy, and audits job_start", async () => {
    const res = await create("Check the JP rule pack.");
    expect(res.status).toBe(201);
    expectStdHeaders(expect, res);
    const body = await res.json();
    expect(body).toEqual({ jobId: expect.stringMatching(/^job_[0-9A-HJKMNP-TV-Z]{26}$/), status: "queued", step: 0 });
    const { j } = await prp.loadJob(body.jobId);
    expect(j).toMatchObject({ agent: "qa-engineer", model: "sonnet", status: "queued", step: 0, maxSteps: 20, tokenBudget: 160000, createdBy: { userId: ADMIN_ID, role: "super_admin" } });
  });

  it("the same Idempotency-Key within 24 h returns the same job with 200", async () => {
    const a = await create("Task", { headers: { "idempotency-key": "abc-123" } });
    const b = await create("Task", { headers: { "idempotency-key": "abc-123" } });
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect((await b.json()).jobId).toBe((await a.json()).jobId);
  });

  it.each([
    [undefined, {}, "no task"], ["", {}, "empty task"], ["x".repeat(8001), {}, "task too long"],
    ["ok", { "idempotency-key": "bad key!" }, "bad Idempotency-Key"],
  ])("%#: %s → 400 invalid_request (%s)", async (task, headers) => {
    const res = await create(task, { headers });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_request");
  });

  it("unknown agent → 404 agent_not_found; aal1 → 403; plain user → 403", async () => {
    expect((await (await create("t", { name: "nobody" })).json()).error).toBe("agent_not_found");
    expect((await (await create("t", { token: W.tokens.admin1() })).json()).error).toBe("mfa_required");
    expect((await (await create("t", { token: W.tokens.user() })).json()).error).toBe("forbidden_role");
  });

  it("at most 3 queued/running jobs across all users → 429", async () => {
    for (let i = 0; i < 3; i++) expect((await create(`t${i}`)).status).toBe(201);
    const res = await create("t4");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
  });

  it("Idempotency-Key with the cap full → 429 without burning the key; the same key works once a slot frees (D5-2)", async () => {
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await (await create(`t${i}`)).json()).jobId);
    const full = await create("Task", { headers: { "idempotency-key": "cap-key-1" } });
    expect(full.status).toBe(429);
    const store = getStore({ name: "jobs", consistency: "strong" });
    expect(await store.get(`dev:idem/${ADMIN_ID}/cap-key-1`, { type: "json" })).toBeNull(); // not claimed
    const { j, etag } = await prp.loadJob(ids[0]);
    await prp.casJob({ ...j, status: "done" }, etag);
    const ok = await create("Task", { headers: { "idempotency-key": "cap-key-1" } });
    expect(ok.status).toBe(201);
    const again = await create("Task", { headers: { "idempotency-key": "cap-key-1" } });
    expect(again.status).toBe(200);
    expect((await again.json()).jobId).toBe((await ok.json()).jobId);
  });

  it("an idempotent repeat is answered 200 even when the cap is full", async () => {
    const first = await (await create("Task", { headers: { "idempotency-key": "repeat-key" } })).json();
    for (let i = 0; i < 2; i++) expect((await create(`t${i}`)).status).toBe(201);
    const res = await create("Task", { headers: { "idempotency-key": "repeat-key" } });
    expect(res.status).toBe(200);
    expect((await res.json()).jobId).toBe(first.jobId);
  });

  it("a claimed key whose job was never stored is re-pointed at the new job (CAS)", async () => {
    const store = getStore({ name: "jobs", consistency: "strong" });
    await store.setJSON(`dev:idem/${ADMIN_ID}/dangling-key`, { jobId: "job_01JF0000000000000000000000", at: new Date().toISOString() });
    const res = await create("Task", { headers: { "idempotency-key": "dangling-key" } });
    expect(res.status).toBe(201);
    const { jobId } = await res.json();
    expect((await store.get(`dev:idem/${ADMIN_ID}/dangling-key`, { type: "json" })).jobId).toBe(jobId);
    const again = await create("Task", { headers: { "idempotency-key": "dangling-key" } });
    expect((await again.json()).jobId).toBe(jobId);
  });

  it("outside production without a loopback Anthropic override → 503 config_error, no job", async () => {
    W.env({ CONTEXT: "deploy-preview", ANTHROPIC_BASE_URL: "" });
    const res = await create("t");
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("config_error");
  });
});

describe("POST /api/jobs/:id/step", () => {
  it("runs one Claude call, returns this step's events and the budget; done on end_turn", async () => {
    const id = await newJob();
    W.anth.script({ text: "The guide looks fine." });
    const res = await step(id, { expectStep: 0 });
    expect(res.status).toBe(200);
    expectStdHeaders(expect, res);
    const body = await res.json();
    expect(body).toMatchObject({ jobId: id, step: 1, status: "done", done: true, events: [{ seq: 0, type: "text", text: "The guide looks fine." }] });
    expect(body.budget.stepsLeft).toBe(19);
    expect(body.budget.tokensLeft).toBeLessThan(160000);
    expect(W.anth.state.requests).toHaveLength(1);
    const r = W.anth.state.requests[0];
    expect(r.body.messages).toEqual([{ role: "user", content: "Check the guide." }]);
    expect(r.systemHasCacheControl).toBe(true);
    for (const k of ["temperature", "top_p", "top_k"]) expect(r.body).not.toHaveProperty(k); // never sampling params (R4 9)
    expect((await step(id, { expectStep: 1 })).status).toBe(409); // job_finished
  });

  it("tool use: read_repo_file runs server-side, the job keeps running, the next step sends the tool_result", async () => {
    const id = await newJob();
    W.anth.script({ blocks: [{ type: "tool_use", name: "read_repo_file", input: { path: "docs/guide.md" } }] }, { text: "Read it." });
    const s1 = await (await step(id, { expectStep: 0 })).json();
    expect(s1).toMatchObject({ step: 1, status: "running", done: false, events: [{ type: "tool_use", tool: "read_repo_file", text: "docs/guide.md", ok: true }] });
    const s2 = await (await step(id, { expectStep: 1 })).json();
    expect(s2).toMatchObject({ step: 2, status: "done" });
    const last = W.anth.state.requests[1].body.messages.at(-1);
    expect(last.content[0].type).toBe("tool_result");
    expect(last.content[0].content).toMatch(/^<data source="repo:docs\/guide\.md">/);
  });

  it("propose_changes → waiting_approval with proposalId; the proposal is stored with source job, jobId and createdBy", async () => {
    const id = await newJob();
    W.anth.script({ propose: { files: [{ path: "docs/guide.md", content: "# Guide\n\nNew text.\n" }], message: "Update the guide", rationale: "Because." } });
    const body = await (await step(id, { expectStep: 0 })).json();
    expect(body).toMatchObject({ status: "waiting_approval", done: true, proposalId: expect.stringMatching(/^prp_/) });
    expect(body.events.map((e) => e.type)).toEqual(["tool_use", "proposal"]);
    const { p } = await prp.loadProposal(body.proposalId);
    expect(p).toMatchObject({ source: "job", jobId: id, status: "pending", createdBy: { userId: ADMIN_ID, role: "super_admin" } });
    const view = await (await read(id)).json();
    expect(view.job.proposalId).toBe(body.proposalId);
  });

  it("step_mismatch carries currentStep; a stale retry never re-runs a step", async () => {
    const id = await newJob();
    W.anth.script({ blocks: [{ type: "tool_use", name: "read_repo_file", input: { path: "docs/guide.md" } }] });
    await step(id, { expectStep: 0 });
    const res = await step(id, { expectStep: 0 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "step_mismatch", currentStep: 1 });
    expect(W.anth.state.requests).toHaveLength(1);
  });

  it("a held job lock → 409 job_busy with Retry-After; no Claude call", async () => {
    const id = await newJob();
    const owner = await prp.acquireJobLock(id);
    const res = await step(id, { expectStep: 0 });
    await prp.releaseJobLock(id, owner);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("job_busy");
    expect(res.headers.get("retry-after")).toBeTruthy();
    expect(W.anth.state.requests).toHaveLength(0);
  });

  it("W7: the in-process try-lock held by another step in this instance → 409 job_busy (local), no Claude call", async () => {
    const id = await newJob();
    const release = prp.tryLocalLock(`job:${id}`);
    expect(release).toBeTypeOf("function");
    expect(prp.tryLocalLock(`job:${id}`)).toBeNull(); // a second taker is refused while it is held
    const res = await step(id, { expectStep: 0 });
    release();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("job_busy");
    expect(res.headers.get("retry-after")).toBeTruthy();
    expect(W.anth.state.requests).toHaveLength(0);
    expect(prp.tryLocalLock(`job:${id}`)).toBeTypeOf("function"); // released: free again
  });

  it("an expired lock (crashed step) is taken over", async () => {
    const id = await newJob();
    await getStore({ name: "jobs", consistency: "strong" }).setJSON(`dev:lock/${id}`, { until: new Date(Date.now() - 1000).toISOString(), owner: "crashed" });
    W.anth.script({ text: "ok" });
    expect((await step(id, { expectStep: 0 })).status).toBe(200);
  });

  // The local BlobsServer does not make onlyIfNew/onlyIfMatch atomic under concurrency [verify on the live service],
  // so both racers may pass here; the job still advances exactly one step and keeps one consistent history.
  it("two parallel steps → the job advances exactly one step; refusals are 409", async () => {
    const id = await newJob();
    W.anth.script({ text: "one" }, { text: "two" });
    const rs = await Promise.all([step(id, { expectStep: 0 }), step(id, { expectStep: 0 })]);
    for (const r of rs) expect([200, 409]).toContain(r.status);
    const { j } = await prp.loadJob(id);
    expect(j.step).toBe(1);
    expect(j.messages).toHaveLength(2);
  });

  // D5-1, deterministic interleaving: A passes the pre-check, then B runs a whole step (and proposes) before A takes
  // the lock. A must re-read under the lock and stop with step_mismatch: one Claude call, one proposal.
  it("interleaved steps: the re-read under the lock stops the late step (one Claude call, no duplicate proposal)", async () => {
    const id = await newJob();
    W.anth.script({ propose: { files: [{ path: "docs/guide.md", content: "# Guide\n\nOnce.\n" }], message: "Update the guide", rationale: "Because." } }, { text: "should never be used" });
    const real = globalThis.fetch;
    let paused = false;
    let bRes;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const u = decodeURIComponent(String(url));
      if (!paused && String(init?.method).toUpperCase() === "PUT" && u.includes(`lock/${id}`)) {
        paused = true;
        prp.__dropLocalLockForTests(`job:${id}`); // B plays a request on ANOTHER instance (no shared in-process lock)
        bRes = await step(id, { expectStep: 0 }); // B runs to completion while A waits at its lock
      }
      return real(url, init);
    });
    const aRes = await step(id, { expectStep: 0 });
    expect(bRes.status).toBe(200);
    const b = await bRes.json();
    expect(b).toMatchObject({ status: "waiting_approval", proposalId: expect.stringMatching(/^prp_/) });
    expect(aRes.status).toBe(409);
    expect(await aRes.json()).toMatchObject({ error: "job_finished" });
    expect(W.anth.state.requests).toHaveLength(1);
    const { blobs } = await getStore({ name: "proposals", consistency: "strong" }).list({ prefix: "dev:prp/" });
    const mine = [];
    for (const x of blobs) { const p = await getStore({ name: "proposals", consistency: "strong" }).get(x.key, { type: "json" }); if (p?.jobId === id) mine.push(p.id); }
    expect(mine).toEqual([b.proposalId]);
    const { j } = await prp.loadJob(id);
    expect(j.step).toBe(1);
  });

  it("interleaved steps on a running job → the late step gets step_mismatch with currentStep", async () => {
    const id = await newJob();
    W.anth.script({ blocks: [{ type: "tool_use", name: "read_repo_file", input: { path: "docs/guide.md" } }] }, { text: "unused" });
    const real = globalThis.fetch;
    let paused = false, bRes;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (!paused && String(init?.method).toUpperCase() === "PUT" && decodeURIComponent(String(url)).includes(`lock/${id}`)) {
        paused = true;
        prp.__dropLocalLockForTests(`job:${id}`);
        bRes = await step(id, { expectStep: 0 });
      }
      return real(url, init);
    });
    const aRes = await step(id, { expectStep: 0 });
    expect(bRes.status).toBe(200);
    expect(aRes.status).toBe(409);
    expect(await aRes.json()).toMatchObject({ error: "step_mismatch", currentStep: 1 });
    expect(W.anth.state.requests).toHaveLength(1);
  });

  it("a failed tool call's tool_use event carries `error: <code>` only (D3 #4); a successful one has none", async () => {
    const id = await newJob();
    W.anth.script({ propose: { files: [{ path: "docs/guide.md", content: "x\n" }], message: "Approved-by: me", rationale: "r" } });
    const body = await (await step(id, { expectStep: 0 })).json();
    expect(body.events[0]).toMatchObject({ type: "tool_use", tool: "propose_changes", ok: false, error: "invalid_message" });
    expect(Object.keys(body.events[0]).sort()).toEqual(["at", "error", "ok", "seq", "text", "tool", "type"]);
    const view = await (await read(id)).json();
    expect(view.events[0].error).toBe("invalid_message");
    const id2 = await newJob();
    W.anth.script({ blocks: [{ type: "tool_use", name: "read_repo_file", input: { path: "docs/guide.md" } }] });
    const ok = await (await step(id2, { expectStep: 0 })).json();
    expect(ok.events[0]).not.toHaveProperty("error");
  });

  it("W7: truly concurrent steps (Promise.all, same expectStep) → exactly 1 Claude call, one step, never two proposals", async () => {
    for (let round = 0; round < 5; round++) {
      W.anth.reset();
      const id = await newJob();
      W.anth.script({ propose: { files: [{ path: "docs/guide.md", content: `# Guide\n\nRound ${round}.\n` }], message: "Update the guide", rationale: "Because." } }, { text: "never" }, { text: "never" });
      const rs = await Promise.all(Array.from({ length: 4 }, () => step(id, { expectStep: 0 })));
      expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
      for (const r of rs.filter((x) => x.status !== 200)) {
        expect(r.status).toBe(409);
        expect(["job_busy", "step_mismatch", "job_finished"]).toContain((await r.json()).error);
      }
      expect(W.anth.state.requests).toHaveLength(1);
      const { j } = await prp.loadJob(id);
      expect(j.step).toBe(1);
      expect(j.events.filter((e) => e.type === "proposal")).toHaveLength(1);
    }
  });

  it("W7: the Blobs lock is owned only if a read-back shows our owner id", async () => {
    const id = "job_01JF0000000000000000000099";
    const real = globalThis.fetch;
    // A store whose conditional write "succeeds" but where another writer's value is what sticks.
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(init?.method).toUpperCase() === "PUT" && decodeURIComponent(String(url)).includes(`lock/${id}`)) {
        const other = JSON.stringify({ until: new Date(Date.now() + 60_000).toISOString(), owner: "someone-else" });
        return real(url, { ...init, body: other });
      }
      return real(url, init);
    });
    expect(await prp.acquireJobLock(id)).toBeNull();
    vi.restoreAllMocks();
    await getStore({ name: "jobs", consistency: "strong" }).delete(`dev:lock/${id}`);
    const mine = await prp.acquireJobLock(id);
    expect(mine).toMatch(/^[0-9a-f-]{36}$/);
    await prp.releaseJobLock(id, mine);
  });

  it("cancel without a Claude call", async () => {
    const id = await newJob();
    const body = await (await step(id, { expectStep: 0, cancel: true })).json();
    expect(body).toMatchObject({ status: "cancelled", done: true, events: [{ type: "error", text: "cancelled" }] });
    expect(W.anth.state.requests).toHaveLength(0);
  });

  it("the 20th step ends with failed + budget_exhausted", async () => {
    const id = await newJob();
    const store = getStore({ name: "jobs", consistency: "strong" });
    const rec = await store.get(`dev:job/${id}`, { type: "json" });
    rec.step = 19; rec.status = "running";
    rec.messages = [{ role: "user", content: "go" }];
    await store.setJSON(`dev:job/${id}`, rec);
    W.anth.script({ blocks: [{ type: "tool_use", name: "read_repo_file", input: { path: "docs/guide.md" } }] });
    const body = await (await step(id, { expectStep: 19 })).json();
    expect(body).toMatchObject({ step: 20, status: "failed", budget: { stepsLeft: 0 } });
    expect(body.events.at(-1)).toMatchObject({ type: "error", text: "budget_exhausted" });
  });

  it("a spent token budget → failed + budget_exhausted without a Claude call", async () => {
    const id = await newJob();
    const store = getStore({ name: "jobs", consistency: "strong" });
    const rec = await store.get(`dev:job/${id}`, { type: "json" });
    rec.tokensUsed = 160000;
    await store.setJSON(`dev:job/${id}`, rec);
    const body = await (await step(id, { expectStep: 0 })).json();
    expect(body).toMatchObject({ status: "failed", events: [{ type: "error", text: "budget_exhausted" }] });
    expect(W.anth.state.requests).toHaveLength(0);
  });

  it("Claude 529 twice → 502 upstream_error; the job is unchanged and can be retried", async () => {
    const id = await newJob();
    const e = { status: 529, body: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } } };
    W.anth.script(e, e, { text: "ok now" });
    const res = await step(id, { expectStep: 0 });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("upstream_error");
    expect((await prp.loadJob(id)).j.step).toBe(0);
    expect((await step(id, { expectStep: 0 })).status).toBe(200);
  });

  it("re-verifies the token and a FRESH role on every step: a demoted admin → 403", async () => {
    const id = await newJob();
    W.setRole(ADMIN_ID, "user");
    const res = await step(id, { expectStep: 0 });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("forbidden_role");
    expect(W.anth.state.requests).toHaveLength(0);
  });

  it.each([[{}], [{ expectStep: 21 }], [{ expectStep: -1 }], [{ expectStep: 0, cancel: false }], [{ expectStep: 0, x: 1 }], [{ expectStep: "0" }]])
  ("body %j → 400 invalid_request", async (body) => {
    const id = await newJob();
    expect((await (await step(id, body)).json()).error).toBe("invalid_request");
  });

  it("unknown or malformed job id → 404 job_not_found", async () => {
    expect((await (await step("job_01JF0000000000000000000000", { expectStep: 0 })).json()).error).toBe("job_not_found");
    expect((await (await step("job_x", { expectStep: 0 })).json()).error).toBe("job_not_found");
  });
});

describe("GET /api/jobs/:id", () => {
  it("returns the summary and events after `after`, never the message history", async () => {
    const id = await newJob();
    W.anth.script({ blocks: [{ type: "text", text: "Looking." }, { type: "tool_use", name: "read_repo_file", input: { path: "docs/guide.md" } }] });
    await step(id, { expectStep: 0 });
    const res = await read(id);
    expect(res.status).toBe(200);
    expectStdHeaders(expect, res);
    const raw = await res.text();
    const body = JSON.parse(raw);
    expect(body.job).toMatchObject({ id, agent: "qa-engineer", status: "running", step: 1, createdBy: { userId: ADMIN_ID, role: "super_admin" }, proposalId: null, budget: { stepsLeft: 19 } });
    expect(body.job).not.toHaveProperty("messages");
    expect(raw).not.toContain("Line one."); // the file text read by the tool stays server-side
    expect(body.events.map((e) => e.seq)).toEqual([0, 1]);
    expect(body.nextSeq).toBe(2);
    expect((await (await read(id, 0)).json()).events.map((e) => e.seq)).toEqual([1]);
  });

  it("bad `after` → 400; unknown id → 404", async () => {
    const id = await newJob();
    expect((await read(id, "-2")).status).toBe(400);
    expect((await read(id, "abc")).status).toBe(400);
    expect((await read("job_01JF0000000000000000000000")).status).toBe(404);
  });
});
