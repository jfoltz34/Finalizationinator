// POST /api/jobs/:id/step, written as a Web-standard (Request, context) => Response
// handler like a Netlify Function. Dependencies are injected so it runs under node:test.
// In production: store = getStore({ name: "jobs", consistency: "strong" }) [verify option
// placement on docs.netlify.com], context = Netlify's Context (requestId, params, url).
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const ajv = new Ajv2020({ strict: true });
addFormats(ajv, ["date-time"]);
const validateBody = ajv.compile(load("./schemas/step-request.schema.json"));

const TERMINAL = new Set(["waiting_approval", "done", "failed", "cancelled"]);

function fail(status, code, message, requestId, { retryable = false, headers = {}, extra = {} } = {}) {
  return Response.json({ error: { code, message, requestId, retryable, ...extra } }, { status, headers });
}

export function makeStepHandler({ store, requireSession, runStep, now = () => Date.now(), maxSteps = 20, lockTtlMs = 60_000 }) {
  return async function step(req, context) {
    const rid = context.requestId;
    // 1. Same-origin POST only (docs/07); 2. session; 3. JSON body.
    if (req.headers.get("origin") !== context.url.origin) return fail(403, "forbidden_origin", "Cross-origin request refused.", rid);
    if (!(await requireSession(req))) return fail(401, "unauthenticated", "Sign in again.", rid);
    if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return fail(415, "unsupported_media_type", "Send application/json.", rid);
    let body;
    try { body = await req.json(); } catch { return fail(400, "invalid_request", "Body is not valid JSON.", rid); }
    if (!validateBody(body)) return fail(400, "invalid_request", "Body does not match the step request schema.", rid);

    const jobId = context.params.id;
    if (!/^job_[0-9A-HJKMNP-TV-Z]{26}$/.test(jobId ?? "")) return fail(404, "job_not_found", "No such job.", rid);
    const jobKey = `jobs/${jobId}`, lockKey = `locks/${jobId}`;

    // Cheap pre-check before the lock (saves a lock write for stale clients). Not trusted: re-checked under the lock.
    const pre = await store.getWithMetadata(jobKey, { type: "json" });
    const check = (r) => {
      if (!r) return fail(404, "job_not_found", "No such job.", rid);
      if (TERMINAL.has(r.data.status)) return fail(409, "job_finished", `Job is ${r.data.status}.`, rid, { extra: { currentStep: r.data.step } });
      if (r.data.step !== body.expectStep) return fail(409, "step_mismatch", "Job moved on; reload it with GET /api/jobs/:id.", rid, { extra: { currentStep: r.data.step } });
      return null;
    };
    const early = check(pre);
    if (early) return early;

    // Lock: create-only write; take over an expired lock with a conditional write on its ETag.
    const lockUntil = now() + lockTtlMs;
    const owner = randomUUID(); // release only our own lock
    let lock = await store.setJSON(lockKey, { until: lockUntil, rid, owner }, { onlyIfNew: true });
    if (!lock.modified) {
      const held = await store.getWithMetadata(lockKey, { type: "json" });
      if (held && held.data.until > now()) {
        const wait = Math.max(1, Math.ceil((held.data.until - now()) / 1000));
        return fail(409, "job_busy", "Another tab is running this job.", rid, { retryable: true, headers: { "Retry-After": String(wait) } });
      }
      lock = held
        ? await store.setJSON(lockKey, { until: lockUntil, rid, owner }, { onlyIfMatch: held.etag })
        : await store.setJSON(lockKey, { until: lockUntil, rid, owner }, { onlyIfNew: true });
      if (!lock.modified) return fail(409, "job_busy", "Another tab is running this job.", rid, { retryable: true, headers: { "Retry-After": "2" } });
    }

    try {
      // Under the lock: re-load and re-check. Another step may have finished between the pre-check and the lock;
      // without this, a second stepper would run the model and its tools (e.g. create a proposal) before its save
      // fails. The save below uses THIS read's etag.
      const rec = await store.getWithMetadata(jobKey, { type: "json" });
      const late = check(rec);
      if (late) return late;
      const job = rec.data;
      let out;
      try {
        out = await runStep(job, { signal: AbortSignal.timeout(20_000) }); // one Claude call + its tools
      } catch (err) {
        if (err?.name === "TimeoutError") return fail(504, "upstream_timeout", "The model took too long. Try the step again.", rid, { retryable: true });
        return fail(502, "upstream_error", "The model call failed. Try the step again.", rid, { retryable: true });
      }
      const nextStep = job.step + 1;
      let status = out.status;
      if (status === "running" && nextStep >= maxSteps) status = "failed"; // step budget (docs/08)
      const seq0 = job.events?.length ?? 0;
      const events = out.events.map((e, i) => ({ seq: seq0 + i, at: new Date(now()).toISOString(), ...e }));
      const saved = await store.setJSON(jobKey, {
        ...job, step: nextStep, status, events: [...(job.events ?? []), ...events],
        tokensUsed: (job.tokensUsed ?? 0) + out.tokens, ...(out.proposalId && { proposalId: out.proposalId }),
      }, { onlyIfMatch: rec.etag });
      if (!saved.modified) return fail(409, "job_busy", "Job changed during the step; reload it.", rid, { retryable: true, headers: { "Retry-After": "1" } });
      return Response.json({
        jobId, step: nextStep, status, done: status !== "running", events,
        ...(out.proposalId && { proposalId: out.proposalId }),
        budget: { stepsLeft: Math.max(0, maxSteps - nextStep), tokensLeft: Math.max(0, job.tokenBudget - (job.tokensUsed ?? 0) - out.tokens) },
      }, { headers: { "Cache-Control": "no-store" } });
    } finally {
      // No conditional delete in Blobs [verify]: re-check the owner first; the TTL covers the remaining gap.
      const cur = await store.getWithMetadata(lockKey, { type: "json" });
      if (cur?.data?.owner === owner) await store.delete(lockKey);
    }
  };
}
