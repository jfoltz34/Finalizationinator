import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { buildUrl, query, phrase, field, and, or, range } from './openfda.mjs';
import { createClient } from '../01-resilient-upstream-client/upstream-client.mjs';

const fixture = readFileSync(new URL('./fixtures/food-enforcement.sample.json', import.meta.url), 'utf8');

test('buildUrl: api_key first, openFDA syntax preserved', () => {
  const u = buildUrl({
    endpoint: 'food/enforcement', apiKey: 'DUMMY',
    search: and(field('product_description', phrase('dietary supplement')), field('report_date', range('20240101', '20241231'))),
    limit: 100, skip: 0,
  });
  assert.equal(u, 'https://api.fda.gov/food/enforcement.json?api_key=DUMMY&search=product_description:"dietary+supplement"+AND+report_date:[20240101+TO+20241231]&limit=100&skip=0');
});

test('buildUrl: count uses .exact; grouping; no key -> no api_key', () => {
  const u = buildUrl({ endpoint: 'food/event.json', search: field('products.industry_code', '54'), count: 'reactions.exact' });
  assert.equal(u, 'https://api.fda.gov/food/event.json?search=products.industry_code:54&count=reactions.exact');
  assert.equal(or('a:1', 'a:2'), '(a:1+OR+a:2)');
});

test('buildUrl enforces documented limits', () => {
  assert.throws(() => buildUrl({ endpoint: 'x', limit: 1001 }), RangeError);
  assert.throws(() => buildUrl({ endpoint: 'x', skip: 25001 }), RangeError);
  assert.doesNotThrow(() => buildUrl({ endpoint: 'x', limit: 1000, skip: 25000 }));
});

test('phrase strips quotes (no query injection)', () => {
  assert.equal(phrase('a" OR b:c'), '"a+OR+b:c"');
});

function mock() {
  const seen = [];
  const s = http.createServer((req, res) => {
    seen.push(req.url);
    if (req.url.includes('nomatch')) { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('{"error":{"code":"NOT_FOUND"}}'); }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(fixture);
  });
  return new Promise((r) => s.listen(0, '127.0.0.1', () => r({ base: `http://127.0.0.1:${s.address().port}`, seen, close: () => { s.closeAllConnections(); s.close(); } })));
}

test('200 -> normalized results with total, source (key stripped) and fetchedAt', async (t) => {
  const m = await mock(); t.after(() => m.close());
  const r = await query({ base: m.base, endpoint: 'food/enforcement', apiKey: 'DUMMY', search: field('classification', phrase('Class II')), limit: 1 }, createClient());
  assert.equal(r.total, 1355); assert.equal(r.results[0].recall_number, 'F-0000-2099'); assert.equal(r.empty, false);
  assert.ok(!r.source.includes('DUMMY')); assert.match(r.fetchedAt, /T/);
  // fetch() percent-encodes the quotes on the wire; that is equivalent for the server
  assert.match(m.seen[0], /^\/food\/enforcement\.json\?api_key=DUMMY&search=classification:(%22|")Class\+II(%22|")&limit=1$/);
  m.close();
});

test('404 = no matches -> empty list, not an error, not retried', async (t) => {
  const m = await mock(); t.after(() => m.close());
  const r = await query({ base: m.base, endpoint: 'food/enforcement', search: field('recalling_firm', 'nomatch') }, createClient());
  assert.deepEqual([r.total, r.results, r.empty], [0, [], true]);
  assert.equal(m.seen.length, 1);
  m.close();
});
