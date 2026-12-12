import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkStateChanging, MemoryStore, hit, tooMany, LIMITS } from './guard.mjs';

const SITE = 'https://qa-export.example.netlify.app/'; // dummy; real value from process.env.URL
const ORIGIN = 'https://qa-export.example.netlify.app';
const req = (init = {}) => new Request(`${ORIGIN}/api/proposals/approve`, {
  method: 'POST',
  body: init.method === 'GET' ? undefined : '{}',
  ...init,
  headers: { 'content-type': 'application/json', origin: ORIGIN, 'sec-fetch-site': 'same-origin', ...(init.headers || {}) },
});

test('same-origin JSON POST passes', () => {
  assert.equal(checkStateChanging(req(), SITE).ok, true);
});

test('Sec-Fetch-Site absent (older browser) falls back to Origin check', () => {
  const r = new Request(`${ORIGIN}/api/x`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', origin: ORIGIN } });
  assert.equal(checkStateChanging(r, SITE).ok, true);
});

const BAD = [
  ['foreign Origin', { headers: { origin: 'https://evil.test' } }, 'origin-mismatch'],
  ['suffix trick', { headers: { origin: 'https://qa-export.example.netlify.app.evil.test' } }, 'origin-mismatch'],
  ['http downgrade', { headers: { origin: 'http://qa-export.example.netlify.app' } }, 'origin-mismatch'],
  ['deploy-preview sibling', { headers: { origin: 'https://deploy-preview-1--qa-export.netlify.app', 'sec-fetch-site': 'same-site' } }, 'sec-fetch-site'],
  ['Origin: null', { headers: { origin: 'null' } }, 'origin-missing'],
  ['no Origin', { headers: { origin: '' } }, 'origin-missing'],
  ['cross-site fetch metadata', { headers: { 'sec-fetch-site': 'cross-site' } }, 'sec-fetch-site'],
  ['text/plain simple request', { headers: { 'content-type': 'text/plain' } }, 'content-type'],
  ['form post', { headers: { 'content-type': 'application/x-www-form-urlencoded' } }, 'content-type'],
  ['GET', { method: 'GET' }, 'method'],
];
for (const [name, init, reason] of BAD) {
  test(`403: ${name}`, async () => {
    const r = checkStateChanging(req(init), SITE);
    assert.equal(r.ok, false);
    assert.equal(r.reason, reason);
    assert.equal(r.response.status, 403);
    assert.equal(await r.response.text(), '{"error":"forbidden"}'); // no detail to the client
  });
}

test('login: 5 allowed, 6th blocked with Retry-After, next window resets', async () => {
  const store = new MemoryStore();
  const t0 = Date.UTC(2026, 11, 12, 10, 0, 0);
  const opt = { kind: 'login', subject: '203.0.113.7', ...LIMITS.login, now: t0 + 60_000 };
  for (let i = 1; i <= 5; i++) assert.equal((await hit(store, opt)).allowed, true, `attempt ${i}`);
  const sixth = await hit(store, opt);
  assert.equal(sixth.allowed, false);
  assert.equal(sixth.retryAfter, 14 * 60);
  const res = tooMany(sixth.retryAfter);
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('retry-after'), '840');
  // other IP unaffected
  assert.equal((await hit(store, { ...opt, subject: '198.51.100.9' })).allowed, true);
  // next window
  assert.equal((await hit(store, { ...opt, now: t0 + 15 * 60_000 })).allowed, true);
});

test('concurrent flood cannot exceed the limit (compare-and-swap)', async () => {
  const store = new MemoryStore();
  const opt = { kind: 'approve', subject: 'sid-dummy', ...LIMITS.approve, now: Date.UTC(2026, 0, 1), maxRetries: 50 };
  const results = await Promise.all(Array.from({ length: 40 }, () => hit(store, opt)));
  assert.equal(results.filter((r) => r.allowed).length, LIMITS.approve.limit);
});

test('naive read-modify-write would have let the flood through (why CAS matters)', async () => {
  const store = new MemoryStore();
  const naive = async () => {
    const cur = await store.getWithMetadata('k');
    const c = cur?.data?.count ?? 0;
    if (c >= 10) return false;
    await store.setJSON('k', { count: c + 1 });
    return true;
  };
  const ok = (await Promise.all(Array.from({ length: 40 }, naive))).filter(Boolean).length;
  assert.ok(ok > 10, `naive allowed ${ok}`);
});

test('store contention exhausts retries -> fail closed', async () => {
  const stuck = { getWithMetadata: async () => null, setJSON: async () => ({ modified: false }) };
  const r = await hit(stuck, { kind: 'login', subject: 'x', ...LIMITS.login });
  assert.equal(r.allowed, false);
});
