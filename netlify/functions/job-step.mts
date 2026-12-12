// POST /api/jobs/:id/step (console) — docs/13 v2 §4.6, docs/08, ADR-002 (Free plan: the browser drives the loop).
// Owner: C1. Reference algorithm: knowledge/software-architect/examples/03-step-endpoint-contract/CONTRACT.md.
//
// One step = at most ONE bounded Claude call plus the tool calls it asks for:
//   gate (requireConsole again on every step: token + fresh role + aal) → `step` rate limit → id → body
//   → strong read → finished? step_mismatch? → in-process try-lock (W7) → per-job Blobs lock (read back: ours?) (onlyIfNew, 60 s TTL, expired lock taken over)
//   → strong RE-read under the lock (etag from this read) → finished? step_mismatch? again (D5-1)
//   → cancel | budget check | Claude call under the request deadline → tools → events → save with onlyIfMatch
//   → release the lock in finally.
// A failed upstream call leaves the job unchanged (same step): the client retries with the same expectStep.
// Token budget counts input + cache-write + output tokens (cache reads are excluded: they are re-reads of the
// same prompt prefix at 0.1x price; docs knowledge/agent-console-engineer/docs/07-prompt-caching.md).
import type { Config, Context } from "@netlify/functions";
import bundle from "./_generated/agents.json" with { type: "json" };
import { HttpError } from "./_lib/auth.mts";
import { consoleGate, deadlineSignal, errorResponse, json, readJson, requestIdOf } from "./_lib/http.mts";
import { modelIdFor } from "./_lib/models.mts";
import { anthropicConfig, streamMessage, systemBlocks, UpstreamError, type ContentBlock, type MessageParam } from "./_lib/anthropic.mts";
import { runTool, TOOL_DEFS, TOOL_NAMES, toolErrorCode } from "./_lib/tools.mts";
import { acquireJobLock, casJob, JOB_ID_RE, loadJob, MAX_EVENTS, releaseJobLock, TERMINAL, tryLocalLock, type Job, type JobEvent } from "./_lib/proposals.mts";
import { tryAudit } from "./_lib/audit.mts";

const ROUTE = "/api/jobs/:id/step";
export const BODY_CAP_BYTES = 1024;
export const MAX_TOKENS_PER_STEP = 8192;
export const MAX_EVENT_TEXT = 4000;
const MAX_STATE_BYTES = 4 * 1024 * 1024; // job record ceiling; past it the job fails instead of growing
const AGENTS = new Map(bundle.agents.map((a) => [a.name, a]));

export function parseStepBody(body: unknown): { expectStep: number; cancel: boolean } {
  const bad = () => new HttpError(400, "invalid_request");
  if (!body || typeof body !== "object" || Array.isArray(body)) throw bad();
  for (const k of Object.keys(body)) if (k !== "expectStep" && k !== "cancel") throw bad();
  const { expectStep, cancel } = body as { expectStep?: unknown; cancel?: unknown };
  if (!Number.isInteger(expectStep) || (expectStep as number) < 0 || (expectStep as number) > 20) throw bad();
  if (cancel !== undefined && cancel !== true) throw bad();
  return { expectStep: expectStep as number, cancel: cancel === true };
}

const budgetOf = (j: Job) => ({ stepsLeft: Math.max(0, j.maxSteps - j.step), tokensLeft: Math.max(0, j.tokenBudget - j.tokensUsed) });

export default async (req: Request, context: Context): Promise<Response> => {
  const t0 = Date.now();
  const requestId = requestIdOf(context);
  let lockOwner: string | null = null;
  let releaseLocal: (() => void) | null = null;
  let jobId = "";
  try {
    const caller = await consoleGate(req, context, { route: ROUTE, methods: ["POST"], kind: "step" });
    jobId = context?.params?.id ?? "";
    if (!JOB_ID_RE.test(jobId)) throw new HttpError(404, "job_not_found");
    const { expectStep, cancel } = parseStepBody(await readJson(req, BODY_CAP_BYTES));

    // Cheap pre-check without the lock (answers most repeats at once), then the authoritative check under it.
    const check = (j: Job) => {
      if (TERMINAL.has(j.status)) throw new HttpError(409, "job_finished");
      if (j.step !== expectStep) throw new HttpError(409, "step_mismatch", {}, { currentStep: j.step });
    };
    const pre = await loadJob(jobId);
    if (!pre) throw new HttpError(404, "job_not_found");
    check(pre.j);

    // W7: in-process try-lock first (same-instance concurrency never reaches Claude, whatever the store does), then
    // the Blobs lock, whose acquire reads the key back and owns it only if it holds our owner id (cross-instance).
    releaseLocal = tryLocalLock(`job:${jobId}`);
    if (!releaseLocal) throw new HttpError(409, "job_busy", { "Retry-After": "2" });
    lockOwner = await acquireJobLock(jobId);
    if (!lockOwner) throw new HttpError(409, "job_busy", { "Retry-After": "2" });
    // D5-1: re-load UNDER the lock (strong read; its etag guards the save) and re-check before any Claude call.
    // A step that finished between the pre-check and the lock is now seen, so no second Claude call or proposal.
    const loaded = await loadJob(jobId);
    if (!loaded) throw new HttpError(404, "job_not_found");
    const { j: job, etag } = loaded;
    check(job);

    const now = () => new Date().toISOString();
    const added: JobEvent[] = [];
    const push = (e: Omit<JobEvent, "seq" | "at">) => { const ev = { seq: job.nextSeq++, at: now(), ...e } as JobEvent; added.push(ev); job.events.push(ev); };

    if (cancel) {
      job.status = "cancelled";
      push({ type: "error", text: "cancelled" });
    } else if (job.step >= job.maxSteps || job.tokensUsed >= job.tokenBudget) {
      job.status = "failed"; job.error = "budget_exhausted";
      push({ type: "error", text: "budget_exhausted" });
    } else {
      const agent = AGENTS.get(job.agent);
      if (!agent) throw new HttpError(404, "agent_not_found");
      const model = modelIdFor(agent.model);
      const cfg = await anthropicConfig(requestId);
      const signal = AbortSignal.any([req.signal, deadlineSignal(t0)]);
      const messages = (job.messages.length ? job.messages : [{ role: "user", content: job.task }]) as MessageParam[];
      const tokensLeft = job.tokenBudget - job.tokensUsed;

      const msg = await streamMessage(cfg, {
        model,
        max_tokens: Math.max(256, Math.min(MAX_TOKENS_PER_STEP, tokensLeft)),
        system: systemBlocks(agent.prompt),
        messages,
        tools: TOOL_DEFS as unknown as unknown[],
        tool_choice: { type: "auto" },
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
      }, signal);
      const u = msg.usage ?? {};
      const used = (Number(u.input_tokens) || 0) + (Number(u.cache_creation_input_tokens) || 0) + (Number(u.output_tokens) || 0);
      job.tokensUsed += used;
      job.status = "running";

      const text = msg.content.filter((b) => b.type === "text").map((b) => String(b.text ?? "")).join("\n").trim();
      if (text) push({ type: "text", text: text.slice(0, MAX_EVENT_TEXT) });

      const convo: MessageParam[] = [...messages, { role: "assistant", content: msg.content }];
      if (msg.stop_reason === "tool_use") {
        const calls = msg.content.filter((b) => b.type === "tool_use");
        if (calls.length === 0 || calls.some((c) => !("input" in c) || (c as { input_invalid?: boolean }).input_invalid)) {
          throw new UpstreamError("upstream_error"); // malformed tool call: never run it, job unchanged
        }
        const results: ContentBlock[] = [];
        for (const call of calls) {
          const name = String(call.name);
          const outcome = await runTool(name, call.input, { agent: agent.name, actor: caller.actor, requestId, source: "job", jobId, signal, route: ROUTE });
          push({ type: "tool_use", tool: (TOOL_NAMES as readonly string[]).includes(name) ? name : "unknown_tool", text: outcome.summary, ok: outcome.ok, ...(outcome.ok ? {} : { error: toolErrorCode(outcome) }) });
          if (outcome.proposal) {
            job.proposalId = outcome.proposal.proposalId;
            job.status = "waiting_approval";
            push({ type: "proposal", text: `Proposed ${outcome.proposal.files} file${outcome.proposal.files === 1 ? "" : "s"}`, proposalId: outcome.proposal.proposalId });
          }
          results.push({ type: "tool_result", tool_use_id: call.id, content: outcome.content, ...(outcome.ok ? {} : { is_error: true }) });
        }
        convo.push({ role: "user", content: results });
      } else {
        job.status = "done"; // end_turn, max_tokens, refusal, stop_sequence: the agent has nothing more to do
      }
      job.messages = convo;
      job.step += 1;
      if (job.status === "running" && (job.step >= job.maxSteps || job.tokensUsed >= job.tokenBudget)) {
        job.status = "failed"; job.error = "budget_exhausted";
        push({ type: "error", text: "budget_exhausted" });
      }
    }

    if (job.events.length > MAX_EVENTS) job.events = job.events.slice(-MAX_EVENTS);
    job.updatedAt = now();
    if (JSON.stringify(job).length > MAX_STATE_BYTES) {
      job.messages = []; job.status = "failed"; job.error = "state_too_large";
      push({ type: "error", text: "state_too_large" });
    }
    if (!(await casJob(job, etag))) throw new HttpError(409, "job_busy", { "Retry-After": "2" }); // someone else wrote meanwhile
    await tryAudit({ type: "job_step", requestId, route: ROUTE, actor: caller.actor, data: { jobId, step: job.step, status: job.status, tokens: job.tokensUsed } });

    return json({
      jobId, step: job.step, status: job.status, done: job.status !== "running",
      ...(job.proposalId && job.status === "waiting_approval" ? { proposalId: job.proposalId } : {}),
      events: added, budget: budgetOf(job),
    }, requestId);
  } catch (err) {
    if (err instanceof UpstreamError) {
      const e = err.code === "upstream_timeout" ? new HttpError(504, "upstream_timeout", { "Retry-After": "2" }) : new HttpError(502, "upstream_error", { "Retry-After": "2" });
      return errorResponse(e, requestId);
    }
    return errorResponse(err, requestId);
  } finally {
    try { if (lockOwner) await releaseJobLock(jobId, lockOwner); } finally { releaseLocal?.(); }
  }
};

export const config: Config = { path: "/api/jobs/:id/step" };
