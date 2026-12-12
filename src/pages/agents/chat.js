// Chat view: streamed replies in a role="log" region, Stop (AbortController), "Run as task" step loop.
// Model text is untrusted: textContent only, never HTML (Trusted Types is enforced by the CSP).
import { h, setChildren, focusHeading } from '../../app/dom.js';
import { api, apiFetch, ApiError, describeError } from '../../app/api.js';
import { SentenceBuffer, readSse, TIMEOUT_TEXT } from './stream.js';
import { loadHistory, saveHistory, clearHistory, buildMessages } from './store.js';
import { runJob, cancelJob } from './jobs.js';

const modelLabel = (a) => ({ opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' }[a.model] ?? a.model);

export function renderChat(root, agent, { backHref, navigate, openProposal }) {
  const name = agent.name;
  let history = loadHistory(name);
  let controller = null;
  let jobCtl = null;
  let job = null; // {id, step}

  const log = h('div', { class: 'log', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions', 'aria-label': `Conversation with ${name}` });
  const status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const input = h('textarea', { id: 'msg', rows: '3', maxlength: '20000', name: 'message' });
  const taskBox = h('input', { type: 'checkbox', id: 'as-task' });
  const send = h('button', { type: 'submit', class: 'btn' }, 'Send');
  const stop = h('button', { type: 'button', class: 'btn btn--secondary', hidden: true }, 'Stop');
  const clear = h('button', { type: 'button', class: 'btn btn--text btn--small' }, 'Clear conversation');

  const bubble = (role, text) => {
    const el = h('article', { class: `bubble bubble--${role}` }, h('p', { class: 'bubble__who' }, role === 'user' ? 'You' : name),
      h('p', { class: 'bubble__text' }, text));
    log.append(el);
    el.scrollIntoView({ block: 'nearest' });
    return el;
  };
  const note = (text, kind = 'info') => log.append(h('p', { class: `msg msg--${kind} note` }, text));
  const proposalCard = (id, text) => {
    const a = h('a', { class: 'btn btn--small', href: `/agents/?proposal=${encodeURIComponent(id)}&agent=${encodeURIComponent(name)}` }, 'Review proposal');
    a.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); openProposal(id); });
    log.append(h('div', { class: 'card note' }, h('p', {}, h('strong', {}, 'Proposal ready: '), text), a));
  };

  for (const m of history) bubble(m.role, m.content);

  function setBusy(on, label = '') {
    send.disabled = on; taskBox.disabled = on; input.readOnly = on;
    stop.hidden = !on;
    status.textContent = on ? label : '';
    log.setAttribute('aria-busy', String(on));
  }
  function showError(text) { note(text, 'error'); status.textContent = text; }

  // Server tool failures arrive as a short summary; show a plain sentence and a next step (Wren D3 #4).
  const TOOL_FAIL = {
    invalid_message: "The proposal was rejected: the commit message isn't allowed. Ask the agent to rephrase it.",
    path_denied: "That file can't be changed from the Console.",
    path_not_allowed: "That file can't be changed from the Console.",
    invalid_path: "That file path isn't allowed. Ask the agent for a different path.",
    github_auth_failed: 'GitHub token expired or invalid; ask the owner to rotate it.',
  };
  const toolFailure = (d) => {
    const code = [d?.error, d?.code, ...(Array.isArray(d?.errors) ? d.errors : []), d?.summary].find((c) => typeof c === 'string' && TOOL_FAIL[c]);
    if (code) return TOOL_FAIL[code];
    return d?.name === 'read_repo_file' ? "The agent couldn't read that file. Ask it to try another path."
      : "The agent's change couldn't be prepared. Try again or ask it to change less.";
  };

  async function chatTurn(text) {
    const msgs = buildMessages(history, text);
    bubble('user', text);
    controller = new AbortController();
    setBusy(true, 'Waiting for the reply...');
    let full = '';
    let frame = 0;
    let seg = null; // the current assistant text block: {committed, pending, sb}
    let newBlock = false; // a tool or proposal came in between: the next text starts a new block
    const paint = () => { frame = 0; if (seg) seg.pending.textContent = seg.sb.pending; };
    const ensureSeg = () => {
      if (seg) return seg;
      const el = bubble('assistant', '');
      const committed = h('span', {});
      const pending = h('span', { 'aria-hidden': 'true' });
      el.querySelector('.bubble__text').append(committed, pending);
      seg = { committed, pending, sb: new SentenceBuffer() };
      return seg;
    };
    const commit = (sg, t) => { sg.committed.append(document.createTextNode(t)); }; // announced: per sentence
    const closeSeg = () => { // finish the open block so notes and later text keep their order
      if (!seg) return;
      for (const t of seg.sb.flush()) commit(seg, t);
      seg.pending.textContent = '';
      seg = null;
      newBlock = true;
    };
    let result = { aborted: false, terminal: false };
    let proposalNote = null;
    let failure = null;
    try {
      const res = await apiFetch(`/api/agents/${encodeURIComponent(name)}/chat`, { method: 'POST', body: { messages: msgs }, signal: controller.signal, headers: { Accept: 'text/event-stream' } });
      setBusy(true, 'The agent is replying...');
      result = await readSse(res.body, {
        text: (d) => {
          if (typeof d?.delta !== 'string' || !d.delta) return;
          const sg = ensureSeg();
          let delta = d.delta;
          if (newBlock && full && !/\s$/.test(full)) delta = `\n\n${delta}`; // a space between separate blocks
          newBlock = false;
          full += delta;
          for (const t of sg.sb.push(delta)) commit(sg, t);
          if (!frame) frame = requestAnimationFrame(paint);
        },
        tool_use: (d) => {
          closeSeg();
          if (d?.ok === false) note(toolFailure(d), 'error');
          else note(`Used ${String(d?.name ?? 'tool')}: ${String(d?.summary ?? '')}`);
        },
        proposal: (d) => { if (typeof d?.proposalId === 'string') { closeSeg(); proposalNote = d; proposalCard(d.proposalId, `${String(d.message ?? '')} (${Number(d.files) || 0} file${d.files === 1 ? '' : 's'})`); } },
        error: (d) => { failure = new ApiError(0, String(d?.error ?? 'error'), d?.requestId ?? null); },
      }, controller.signal);
    } catch (err) {
      failure = err;
    }
    if (frame) cancelAnimationFrame(frame);
    closeSeg();
    // A stream that ends with no `done` or `error` was cut off by the platform: show it as upstream_timeout.
    if (!failure && !result.aborted && !result.terminal) failure = new ApiError(504, 'upstream_timeout');
    if (failure) {
      const text504 = failure instanceof ApiError && failure.code === 'upstream_timeout' ? TIMEOUT_TEXT : describeError(failure);
      showError(text504);
    }
    if (result.aborted) note('Stopped.');
    if (full.trim()) history = [...history, { role: 'user', content: text }, { role: 'assistant', content: full.slice(0, 20000) }];
    else if (proposalNote) history = [...history, { role: 'user', content: text }, { role: 'assistant', content: '(Proposed changes; no text reply.)' }];
    saveHistory(name, history);
    controller = null;
    setBusy(false);
    input.focus();
    return !failure;
  }

  function jobEvents(events) {
    for (const e of events) {
      if (e.type === 'text') bubble('assistant', String(e.text ?? ''));
      else if (e.type === 'tool_use') { if (e.ok === false) note(toolFailure({ name: e.tool, summary: e.text, error: e.error }), 'error'); else note(`Used ${String(e.tool ?? 'tool')}: ${String(e.text ?? '')}`); }
      else if (e.type === 'proposal' && typeof e.proposalId === 'string') proposalCard(e.proposalId, String(e.text ?? 'Proposal'));
      else if (e.type === 'error') note(`The task stopped: ${String(e.text ?? 'error')}`, 'error');
    }
  }
  const progress = (p) => { status.textContent = `Task ${p.status}, step ${p.step}.${p.budget ? ` Steps left: ${p.budget.stepsLeft}.` : ''}`; };
  const stepCall = (id) => (expectStep, cancel = false) => api(`/api/jobs/${id}/step`, { method: 'POST', body: cancel ? { expectStep, cancel: true } : { expectStep }, redirect: false });
  const getJob = (id) => (after) => api(`/api/jobs/${id}?after=${after}`, { redirect: false });

  async function taskTurn(text) {
    bubble('user', text);
    setBusy(true, 'Starting the task...');
    jobCtl = new AbortController();
    try {
      const created = await api(`/api/agents/${encodeURIComponent(name)}/jobs`, { method: 'POST', body: { task: text }, headers: { 'Idempotency-Key': crypto.randomUUID() }, redirect: false });
      job = { id: created.jobId, step: created.step };
      const waitVisible = () => new Promise((r) => document.addEventListener('visibilitychange', function f() { if (document.visibilityState === 'visible') { document.removeEventListener('visibilitychange', f); r(); } }));
      const last = await runJob({
        stepCall: stepCall(job.id), getJob: getJob(job.id), step: job.step, signal: jobCtl.signal,
        on: { events: jobEvents, progress: (p) => { job.step = p.step; progress(p); } },
        visible: () => document.visibilityState === 'visible', untilVisible: waitVisible,
      });
      if (jobCtl.signal.aborted) {
        await cancelJob({ stepCall: stepCall(job.id), getJob: getJob(job.id), step: job.step }).catch(() => {});
        note('Task cancelled.');
      } else if (last.status === 'failed') showError('The task failed. See the messages above.');
      else status.textContent = `Task ${last.status}.`;
    } catch (err) { showError(describeError(err)); }
    jobCtl = null; job = null;
    setBusy(false); input.focus();
  }

  const form = h('form', { class: 'composer', novalidate: true },
    h('label', { for: 'msg' }, `Message to ${name}`), input,
    h('div', { class: 'check' }, taskBox, h('label', { for: 'as-task' }, 'Run as task (longer work in steps; the agent can propose changes)')),
    h('div', { class: 'actions' }, send, stop, clear));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) { status.textContent = 'Type a message first.'; input.focus(); return; }
    input.value = '';
    const ok = taskBox.checked ? await taskTurn(text) : await chatTurn(text);
    if (ok === false) input.value = text; // keep the text so it can be sent again
  });
  stop.addEventListener('click', () => { controller?.abort(); jobCtl?.abort(); });
  // Clear asks for a second press so a stray tap cannot wipe the conversation.
  let clearTimer = 0;
  clear.addEventListener('click', () => {
    if (!clearTimer) {
      clear.textContent = 'Press again to clear';
      status.textContent = 'Press Clear again to delete this conversation.';
      clearTimer = setTimeout(() => { clearTimer = 0; clear.textContent = 'Clear conversation'; status.textContent = ''; }, 5000);
      return;
    }
    clearTimeout(clearTimer); clearTimer = 0; clear.textContent = 'Clear conversation';
    clearHistory(name); history = []; log.replaceChildren(); status.textContent = 'Conversation cleared.';
  });

  setChildren(root,
    h('p', {}, h('a', { href: backHref, onclick: navigate(backHref) }, '← All agents')),
    h('h1', { id: 'view-h', tabindex: '-1' }, name),
    h('p', { class: 'agent-meta' }, h('span', { class: 'badge' }, modelLabel(agent)), ' ', agent.personality),
    log, status, form);
  focusHeading(document.getElementById('view-h'));
}
