// "Run as task": the browser-driven step loop (ADR-002, docs/13 §4.6). Pure logic with injected calls.
export const BACKOFF_MS = [1000, 2000, 4000]; // max 3 tries
const sleepMs = (ms, signal) => new Promise((resolve) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

export const isRetryable = (err) =>
  err?.code === 'job_busy' || err?.status === 429 || err?.status === 502 || err?.status === 504;

/**
 * @param {object} o
 * @param {(expectStep:number)=>Promise<any>} o.stepCall   POST /api/jobs/:id/step
 * @param {(after:number)=>Promise<any>} o.getJob          GET /api/jobs/:id?after=
 * @param {number} o.step  current step as last seen
 * @param {{events?:(evs:any[])=>void, progress?:(p:any)=>void}} o.on
 * @param {AbortSignal} o.signal
 * @param {()=>boolean} [o.visible]  false while the tab is hidden: wait before the next step
 * @param {()=>Promise<void>} [o.untilVisible]
 * @param {(ms:number, s?:AbortSignal)=>Promise<void>} [o.sleep]
 * @returns {Promise<{status:string, proposalId?:string|null, step:number}>} last state
 */
export async function runJob({ stepCall, getJob, step, on = {}, signal, visible = () => true, untilVisible = async () => {}, sleep = sleepMs, lastSeq = -1 }) {
  let tries = 0;
  const emit = (events) => {
    const fresh = (events ?? []).filter((e) => typeof e?.seq === 'number' && e.seq > lastSeq);
    for (const e of fresh) lastSeq = Math.max(lastSeq, e.seq);
    if (fresh.length) on.events?.(fresh);
  };
  const resync = async () => {
    const r = await getJob(lastSeq);
    emit(r.events);
    return r.job;
  };
  let state = { status: 'running', step, proposalId: null };
  while (!signal?.aborted && state.status === 'running') {
    if (!visible()) {
      await untilVisible();
      const job = await resync(); // the tab was hidden: catch up before stepping
      state = { status: job.status, step: job.step, proposalId: job.proposalId ?? null };
      on.progress?.(state);
      continue;
    }
    try {
      const res = await stepCall(state.step);
      tries = 0;
      emit(res.events);
      state = { status: res.status, step: res.step, proposalId: res.proposalId ?? null, budget: res.budget };
      on.progress?.(state);
    } catch (err) {
      if (err?.code === 'step_mismatch') {
        const job = await resync();
        state = { status: job.status, step: job.step, proposalId: job.proposalId ?? null };
        on.progress?.(state);
      } else if (isRetryable(err) && tries < BACKOFF_MS.length) {
        const wait = Math.max(BACKOFF_MS[tries], (err.retryAfter ?? 0) * 1000);
        tries += 1;
        await sleep(wait, signal);
      } else throw err;
    }
  }
  return state;
}

/** Cancel without a Claude call. Resyncs the step once on a mismatch and waits out a busy lock. */
export async function cancelJob({ stepCall, getJob, step, sleep = sleepMs }) {
  let current = step;
  for (let i = 0; i <= BACKOFF_MS.length; i += 1) {
    try { return await stepCall(current, true); } catch (err) {
      if (err?.code === 'step_mismatch') current = (await getJob(-1)).job.step;
      else if (isRetryable(err) && i < BACKOFF_MS.length) await sleep(BACKOFF_MS[i]);
      else throw err;
    }
  }
  return null;
}
