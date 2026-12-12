import test from 'node:test';
import assert from 'node:assert/strict';
import { readChatStream, SentenceBuffer } from './sentence-stream.mjs';

const enc = new TextEncoder();
const streamOf = (chunks, delay = 0) => new ReadableStream({
  async start(c) {
    for (const ch of chunks) { c.enqueue(enc.encode(ch)); if (delay) await new Promise(r => setTimeout(r, delay)); }
    c.close();
  },
});

test('buffers across chunk boundaries and announces per sentence', async () => {
  const sentences = [];
  await readChatStream(streamOf(['Gelatin is bovine. Halal', ' status? Check the', ' CoA.']), { onSentence: s => sentences.push(s) });
  assert.deepEqual(sentences, ['Gelatin is bovine.', 'Halal status?', 'Check the CoA.']);
});

test('a multi-byte character split across chunks is decoded intact', async () => {
  const bytes = enc.encode('日本の規制。 次の文。');
  const out = [];
  const body = new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 4)); c.enqueue(bytes.slice(4)); c.close(); } });
  await readChatStream(body, { onSentence: s => out.push(s) });
  assert.deepEqual(out, ['日本の規制。 次の文。']);   // 。is not a boundary here by design (see README)
  assert.ok(!out.join('').includes('\uFFFD'));
});

test('pending text is not announced until a boundary arrives', async () => {
  const sb = new SentenceBuffer();
  assert.deepEqual(sb.push('Hello wor'), []);
  assert.equal(sb.pending, 'Hello wor');
  assert.deepEqual(sb.push('ld. Next'), ['Hello world.']);
  assert.deepEqual(sb.flush(), ['Next']);
});

test('abort stops reading and reports aborted', async () => {
  const ac = new AbortController();
  const got = [];
  const p = readChatStream(streamOf(['One. ', 'Two. ', 'Three. ', 'Four. '], 30), { signal: ac.signal, onSentence: s => got.push(s) });
  setTimeout(() => ac.abort(), 50);
  const r = await p;
  assert.equal(r.aborted, true);
  assert.ok(got.length < 4, `got ${got.length}`);
});
