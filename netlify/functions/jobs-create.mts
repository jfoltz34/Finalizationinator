// POST /api/agents/:name/jobs (console) — docs/13 v2 §4.5, docs/08 step loop (ADR-002). Owner: C1.
// Order (§2.3): method → JSON/Origin → config → authfail → requireConsole → `jobs` rate limit → agent → Idempotency-Key →
// body (32 KB, {task} 1-8000 chars) → Anthropic config (preview backstop: 503 outside production without a loopback
// test override) → idempotent repeat? → global cap (3 queued/running) → create → audit job_start.
// No Claude call here: the browser drives the job with POST /api/jobs/:id/step.
import type { Config, Context } from "@netlify/functions";
import bundle from "./_generated/agents.json" with { type: "json" };
import { HttpError } from "./_lib/auth.mts";
import { AGENT_NAME_RE, consoleGate, errorResponse, json, readJson, requestIdOf } from "./_lib/http.mts";
import { modelIdFor } from "./_lib/models.mts";
import { anthropicConfig } from "./_lib/anthropic.mts";
import { claimIdempotency, countActiveJobs, IDEM_KEY_RE, loadJob, MAX_STEPS, newJobId, saveNewJob, TOKEN_BUDGET, type Job } from "./_lib/proposals.mts";
import { tryAudit } from "./_lib/audit.mts";

const ROUTE = "/api/agents/:name/jobs";
export const BODY_CAP_BYTES = 32 * 1024;
export const MAX_ACTIVE_JOBS = 3;
const AGENTS = new Map(bundle.agents.map((a) => [a.name, a]));

export function parseJobBody(body: unknown): string {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "invalid_request");
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "task") throw new HttpError(400, "invalid_request");
  const task = (body as { task: unknown }).task;
  if (typeof task !== "string" || task.trim().length < 1 || task.length > 8000) throw new HttpError(400, "invalid_request");
  return task;
}

export default async (req: Request, context: Context): Promise<Response> => {
  const requestId = requestIdOf(context);
  try {
    const caller = await consoleGate(req, context, { route: ROUTE, methods: ["POST"], kind: "jobs" });
    const name = context?.params?.name ?? "";
    const agent = AGENT_NAME_RE.test(name) && name.length <= 64 ? AGENTS.get(name) : undefined;
    if (!agent) throw new HttpError(404, "agent_not_found");
    const idem = req.headers.get("idempotency-key");
    if (idem !== null && !IDEM_KEY_RE.test(idem)) throw new HttpError(400, "invalid_request");
    const task = parseJobBody(await readJson(req, BODY_CAP_BYTES));
    await anthropicConfig(requestId); // a job that can never step is not created
    modelIdFor(agent.model); // L-4: refuse an unknown alias now, not at step 1

    const jobId = newJobId();
    if (idem) {
      const claim = await claimIdempotency(caller.user.userId, idem, jobId);
      if (!claim.claimed) {
        const prev = await loadJob(claim.jobId);
        if (prev) return json({ jobId: prev.j.id, status: prev.j.status, step: prev.j.step }, requestId, 200);
        // the earlier request claimed the key but never stored its job: fall through and create ours under a fresh id
      }
    }
    if (await countActiveJobs() >= MAX_ACTIVE_JOBS) throw new HttpError(429, "rate_limited", { "Retry-After": "60" });

    const now = new Date().toISOString();
    const job: Job = {
      id: jobId, agent: agent.name, model: agent.model, task, status: "queued",
      step: 0, maxSteps: MAX_STEPS, tokenBudget: TOKEN_BUDGET, tokensUsed: 0,
      createdAt: now, updatedAt: now, createdBy: { userId: caller.user.userId, role: caller.role },
      messages: [], events: [], nextSeq: 0, proposalId: null, error: null,
    };
    await saveNewJob(job);
    await tryAudit({ type: "job_start", requestId, route: ROUTE, actor: caller.actor, data: { jobId, agent: agent.name, model: agent.model } });
    return json({ jobId, status: "queued", step: 0 }, requestId, 201);
  } catch (err) {
    return errorResponse(err, requestId);
  }
};

export const config: Config = { path: "/api/agents/:name/jobs" };
