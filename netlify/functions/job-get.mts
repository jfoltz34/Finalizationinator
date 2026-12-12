// GET /api/jobs/:id?after=<seq> (console) — docs/13 v2 §4.7. Owner: C1.
// Returns the job summary and at most 200 events after `after`. Never the Claude message history.
import type { Config, Context } from "@netlify/functions";
import { HttpError } from "./_lib/auth.mts";
import { consoleGate, errorResponse, json, requestIdOf } from "./_lib/http.mts";
import { JOB_ID_RE, loadJob, MAX_EVENTS } from "./_lib/proposals.mts";

const ROUTE = "/api/jobs/:id";

export default async (req: Request, context: Context): Promise<Response> => {
  const requestId = requestIdOf(context);
  try {
    await consoleGate(req, context, { route: ROUTE, methods: ["GET"], kind: "read" });
    const id = context?.params?.id ?? "";
    if (!JOB_ID_RE.test(id)) throw new HttpError(404, "job_not_found");
    const raw = new URL(req.url).searchParams.get("after");
    const after = raw === null ? -1 : /^-?\d{1,9}$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isInteger(after) || after < -1) throw new HttpError(400, "invalid_request");
    const loaded = await loadJob(id);
    if (!loaded) throw new HttpError(404, "job_not_found");
    const j = loaded.j;
    const events = j.events.filter((e) => e.seq > after).slice(0, MAX_EVENTS);
    return json({
      job: {
        id: j.id, agent: j.agent, task: j.task, status: j.status, step: j.step,
        createdAt: j.createdAt, updatedAt: j.updatedAt, createdBy: j.createdBy, proposalId: j.proposalId,
        budget: { stepsLeft: Math.max(0, j.maxSteps - j.step), tokensLeft: Math.max(0, j.tokenBudget - j.tokensUsed) },
      },
      events,
      nextSeq: j.nextSeq,
    }, requestId);
  } catch (err) {
    return errorResponse(err, requestId);
  }
};

export const config: Config = { path: "/api/jobs/:id" };
