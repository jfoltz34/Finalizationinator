import { readChatStream } from '/sentence-stream.mjs';

const log = document.getElementById('log');
const pendingEl = document.getElementById('pending');
const stateEl = document.getElementById('state');
const start = document.getElementById('start');
const stop = document.getElementById('stop');
let controller = null;

// rAF-throttled visible update: many chunks per frame collapse to one DOM write.
let latest = '', scheduled = false;
const showPending = (t) => {
  latest = t;
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => { scheduled = false; pendingEl.textContent = latest; });  // textContent only
};

start.addEventListener('click', async () => {
  controller = new AbortController();
  log.replaceChildren(); pendingEl.textContent = '';
  start.disabled = true; stop.disabled = false; stateEl.textContent = 'Streaming reply';
  try {
    const res = await fetch('/api/chat', { credentials: 'same-origin', signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { aborted } = await readChatStream(res.body, {
      signal: controller.signal,
      onPending: showPending,
      onSentence: (s) => { const p = document.createElement('p'); p.textContent = s; log.append(p); },
    });
    stateEl.textContent = aborted ? 'Stopped' : 'Reply complete';
  } catch (e) {
    stateEl.textContent = 'Could not load the reply. Try again.';
  } finally {
    start.disabled = false; stop.disabled = true; start.focus();
  }
});
stop.addEventListener('click', () => controller?.abort());
