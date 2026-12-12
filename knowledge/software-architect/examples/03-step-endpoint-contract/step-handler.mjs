// POST /api/jobs/:id/step, written as a Web-standard (Request, context) => Response
// handler like a Netlify Function. Dependencies are injected so it runs under node:test.
// In production: store = getStore({ name: "jobs", consistency: "strong" }) [verify option
// placement on docs.netlify.com], context = Netlify's Context (requestId, params, url).
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { readFileSync } from "node:fs";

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

    const rec = await store.getWithMetadata(jobKey, { type: "json" });
    if (!rec) return fail(404, "job_not_found", "No such job.", rid);
    const job = rec.data;
    if (TERMINAL.has(job.status)) return fail(409, "job_finished", `Job is ${job.status}.`, rid, { extra: { currentStep: job.step } });
    if (job.step !== body.expectStep) return fail(409, "step_mismatch", "Job moved on; reload it with GET /api/jobs/:id.", rid, { extra: { currentStep: job.step } });

    // Lock: create-only write; take over an expired lock with a conditional write on its ETag.
    const lockUntil = now() + lockTtlMs;
    let lock = await store.setJSON(lockKey, { until: lockUntil, rid }, { onlyIfNew: true });
    if (!lock.modified) {
      const held = await store.getWithMetadata(lockKey, { type: "json" });
      if (held && held.data.until > now()) {
        const wait = Math.max(1, Math.ceil((held.data.until - now()) / 1000));
        return fail(409, "job_busy", "Another tab is running this job.", rid, { retryable: true, headers: { "Retry-After": String(wait) } });
      }
      lock = held
        ? await store.setJSON(lockKey, { until: lockUntil, rid }, { onlyIfMatch: held.etag })
        : await store.setJSON(lockKey, { until: lockUntil, rid }, { onlyIfNew: true });
      if (!lock.modified) return fail(409, "job_busy", "Another tab is running this job.", rid, { retryable: true, headers: { "Retry-After": "2" } });
    }

    try {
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
      await store.delete(lockKey);
    }
  };
}
