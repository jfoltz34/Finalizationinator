import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createClient, cacheKey, parseRetryAfter, UpstreamError } from './upstream-client.mjs';

function startMock(handler) {
  const hits = [];
  const server = http.createServer((req, res) => { hits.push(req.url); handler(req, res, hits.length); });
  return new Promise((r) => server.listen(0, '127.0.0.1', () =>
    r({ url: `http://127.0.0.1:${server.address().port}`, hits, close: () => server.closeAllConnections?.() || server.close() })));
}
const json = (res, code, body, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
const fast = { sleep: async () => {}, baseDelayMs: 1 };

test('success returns {data, fetchedAt, source} and caches (api_key not in key)', async () => {
  const m = await startMock((q, res) => json(res, 200, { ok: 1 }));
  const c = createClient({ ...fast });
  const a = await c.getJson(`${m.url}/x?b=2&a=1&api_key=SECRET-DUMMY`);
  const b = await c.getJson(`${m.url}/x?a=1&b=2`);
  assert.equal(a.fromCache, false); assert.equal(b.fromCache, true);
  assert.equal(m.hits.length, 1);
  assert.equal(a.source, m.url); assert.match(a.fetchedAt, /^\d{4}-\d\d-\d\dT/);
  assert.ok(![...c.cache.keys()].some((k) => k.includes('SECRET')));
  m.close();
});

test('429 with Retry-After: one retry waits the advertised time then succeeds', async () => {
  const m = await startMock((q, res, n) => n === 1 ? json(res, 429, {}, { 'retry-after': '2' }) : json(res, 200, { ok: 1 }));
  const waits = [];
  const c = createClient({ sleep: async (ms) => waits.push(ms) });
  const r = await c.getJson(`${m.url}/x`);
  assert.deepEqual(r.data, { ok: 1 }); assert.equal(m.hits.length, 2); assert.deepEqual(waits, [2000]);
  m.close();
});

test('503 twice -> UpstreamError unavailable after exactly 2 attempts, no upstream body leaked', async () => {
  const m = await startMock((q, res) => json(res, 503, { secret: 'internal stack' }));
  const c = createClient({ ...fast });
  await assert.rejects(c.getJson(`${m.url}/x`), (e) => e instanceof UpstreamError && e.kind === 'unavailable' && !e.message.includes('internal'));
  assert.equal(m.hits.length, 2);
  m.close();
});

test('400 is never retried', async () => {
  const m = await startMock((q, res) => json(res, 400, {}));
  await assert.rejects(createClient({ ...fast }).getJson(`${m.url}/x`), (e) => e.kind === 'rejected');
  assert.equal(m.hits.length, 1);
  m.close();
});

test('slow upstream hits AbortSignal.timeout -> kind timeout (after retry)', async () => {
  const m = await startMock(() => { /* never answers */ });
  const c = createClient({ ...fast, timeoutMs: 50 });
  await assert.rejects(c.getJson(`${m.url}/x`), (e) => e.kind === 'timeout');
  assert.equal(m.hits.length, 2);
  m.close();
});

test('acceptStatuses lets caller treat 404 as a normal (empty) answer, without retry', async () => {
  const m = await startMock((q, res) => json(res, 404, { error: 'none' }));
  const r = await createClient({ ...fast }).getJson(`${m.url}/x`, { acceptStatuses: [404] });
  assert.equal(r.status, 404); assert.equal(r.data, null); assert.equal(m.hits.length, 1);
  m.close();
});

test('invalid JSON -> kind format', async () => {
  const m = await startMock((q, res) => { res.writeHead(200); res.end('<html>'); });
  await assert.rejects(createClient({ ...fast }).getJson(`${m.url}/x`), (e) => e.kind === 'format');
  m.close();
});

test('helpers', () => {
  assert.equal(parseRetryAfter('120'), 120000);
  assert.equal(parseRetryAfter('Wed, 21 Oct 2015 07:28:00 GMT', Date.parse('Wed, 21 Oct 2015 07:27:50 GMT')), 10000);
  assert.equal(parseRetryAfter('nonsense'), null);
  assert.equal(cacheKey('https://a.b/x?z=1&api_key=k&a=2'), 'https://a.b/x?a=2&z=1');
});
