// Front-end logic: SSE parsing, a stream cut off without done/error, history building, the job step loop.
import { describe, expect, test } from 'vitest';
import { SseParser, SentenceBuffer, readSse } from '../../src/pages/agents/stream.js';
import { buildMessages } from '../../src/pages/agents/store.js';
import { runJob, cancelJob, BACKOFF_MS } from '../../src/pages/agents/jobs.js';
import { parseUnifiedDiff } from '../../src/pages/agents/diff.js';

const enc = new TextEncoder();
const bodyOf = (...chunks) => new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(enc.encode(x)); c.close(); } });
const ev = (e, d) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;

describe('SSE', () => {
  test('parses events split across chunks and ignores ": ping" comments', () => {
    const p = new SseParser();
    const out = [...p.push(': ping\n\nevent: text\nda'), ...p.push('ta: {"delta":"Hi"}\n\n')];
    expect(out).toEqual([{ event: 'text', data: { delta: 'Hi' } }]);
  });
  test('a stream that ends with no done or error is NOT terminal (shown as upstream_timeout)', async () => {
    const seen = [];
    const r = await readSse(bodyOf(ev('text', { delta: 'Partial answer' })), { text: (d) => seen.push(d.delta) });
    expect(seen).toEqual(['Partial answer']);
    expect(r.terminal).toBe(false);
    expect(r.aborted).toBe(false);
  });
  test.each(['done', 'error'])('a stream with %s is terminal', async (t) => {
    const r = await readSse(bodyOf(ev('text', { delta: 'x' }), ev(t, { requestId: 'r' })), {});
    expect(r.terminal).toBe(true);
  });
  test('a raw model delta stays a plain string for textContent', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    let got;
    await readSse(bodyOf(ev('text', { delta: evil }), ev('done', {})), { text: (d) => { got = d.delta; } });
    expect(got).toBe(evil);
  });
});

describe('SentenceBuffer', () => {
  test('releases only complete sentences', () => {
    const b = new SentenceBuffer();
    expect(b.push('One. Tw')).toEqual(['One. ']);
    expect(b.pending).toBe('Tw');
    expect(b.push('o.  Three')).toEqual(['Two.  ']);
    expect(b.flush()).toEqual(['Three']);
  });
});

describe('buildMessages', () => {
  test('alternates, ends with user, max 40, first is user', () => {
    const hist = Array.from({ length: 60 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` }));
    const m = buildMessages(hist, 'next');
    expect(m.length).toBeLessThanOrEqual(40);
    expect(m[0].role).toBe('user');
    expect(m.at(-1)).toEqual({ role: 'user', content: 'next' });
    m.forEach((x, i) => expect(x.role).toBe(i % 2 ? 'assistant' : 'user'));
  });
  test('drops an unanswered trailing user turn', () => {
    expect(buildMessages([{ role: 'user', content: 'a' }], 'b')).toEqual([{ role: 'user', content: 'b' }]);
  });
});

describe('diff parser', () => {
  test('marks add, del, ctx; headers are meta', () => {
    const rows = parseUnifiedDiff('--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n a\n-b\n+c\n');
    expect(rows.map((r) => r.kind)).toEqual(['meta', 'meta', 'hunk', 'ctx', 'del', 'add']);
  });
});

describe('job step loop', () => {
  const sig = () => new AbortController().signal;
  const err = (code, status = 409, retryAfter = null) => Object.assign(new Error(code), { code, status, retryAfter });
  test('steps until the status leaves running', async () => {
    const calls = [];
    const last = await runJob({
      step: 0, signal: sig(), getJob: async () => { throw new Error('unused'); },
      stepCall: async (s) => { calls.push(s); return s < 2 ? { step: s + 1, status: 'running', events: [{ seq: s, type: 'text', text: 't' }] } : { step: 3, status: 'waiting_approval', proposalId: 'prp_x', events: [] }; },
    });
    expect(calls).toEqual([0, 1, 2]);
    expect(last).toMatchObject({ status: 'waiting_approval', proposalId: 'prp_x' });
  });
  test('backs off 1s, 2s, 4s on job_busy and then gives up', async () => {
    const waits = [];
    await expect(runJob({
      step: 0, signal: sig(), getJob: async () => ({}), sleep: async (ms) => waits.push(ms),
      stepCall: async () => { throw err('job_busy'); },
    })).rejects.toMatchObject({ code: 'job_busy' });
    expect(waits).toEqual(BACKOFF_MS);
  });
  test('step_mismatch resyncs from GET job and continues; events are not duplicated', async () => {
    const got = [];
    let first = true;
    await runJob({
      step: 1, signal: sig(), on: { events: (e) => got.push(...e) },
      getJob: async () => ({ job: { status: 'running', step: 4 }, events: [{ seq: 5, type: 'text', text: 'a' }] }),
      stepCall: async (s) => {
        if (first) { first = false; throw err('step_mismatch'); }
        expect(s).toBe(4);
        return { step: 5, status: 'done', events: [{ seq: 5, type: 'text', text: 'a' }, { seq: 6, type: 'text', text: 'b' }] };
      },
    });
    expect(got.map((e) => e.seq)).toEqual([5, 6]);
  });
  test('a hidden tab waits, resyncs, then continues', async () => {
    let hidden = true; let resynced = 0;
    await runJob({
      step: 0, signal: sig(), visible: () => !hidden,
      untilVisible: async () => { hidden = false; },
      getJob: async () => { resynced += 1; return { job: { status: 'running', step: 2 }, events: [] }; },
      stepCall: async (s) => { expect(s).toBe(2); return { step: 3, status: 'done', events: [] }; },
    });
    expect(resynced).toBe(1);
  });
  test('cancel resyncs the step on a mismatch', async () => {
    const seen = [];
    await cancelJob({ step: 1, getJob: async () => ({ job: { step: 7 } }), stepCall: async (s, c) => { seen.push([s, c]); if (s === 1) throw err('step_mismatch'); return { status: 'cancelled' }; } });
    expect(seen).toEqual([[1, true], [7, true]]);
  });
});
