import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { readFileSync } from 'node:fs';
import { ecfrUrls, fetchXml, sectionHeading, latestIssueDate } from './ecfr.mjs';

const xml = readFileSync(new URL('./fixtures/title-21-part-111-section-1.sample.xml', import.meta.url), 'utf8');

test('URL builders', () => {
  assert.equal(ecfrUrls.titles(), 'https://www.ecfr.gov/api/versioner/v1/titles.json');
  assert.equal(ecfrUrls.structure('2026-12-01', 21), 'https://www.ecfr.gov/api/versioner/v1/structure/2026-12-01/title-21.json');
  assert.equal(ecfrUrls.fullXml('2026-12-01', 21, { part: 111 }), 'https://www.ecfr.gov/api/versioner/v1/full/2026-12-01/title-21.xml?part=111');
  assert.equal(ecfrUrls.fullXml('2026-12-01', 21, { part: 101, section: '101.36' }), 'https://www.ecfr.gov/api/versioner/v1/full/2026-12-01/title-21.xml?part=101&section=101.36');
  assert.equal(ecfrUrls.versions(21, { part: 111 }), 'https://www.ecfr.gov/api/versioner/v1/versions/title-21.json?part=111');
});

test('builders reject path/query injection', () => {
  assert.throws(() => ecfrUrls.fullXml('2026-12-01/../x', 21), TypeError);
  assert.throws(() => ecfrUrls.fullXml('2026-12-01', '21/../../x'), TypeError);
  assert.throws(() => ecfrUrls.fullXml('2026-12-01', 21, { part: '111&x=1' }), TypeError);
});

test('latestIssueDate (shape assumed)', () => {
  assert.equal(latestIssueDate({ titles: [{ number: 21, latest_issue_date: '2026-11-28' }] }, 21), '2026-11-28');
  assert.equal(latestIssueDate({ titles: [] }, 21), null);
});

test('fetchXml sends Accept-Encoding gzip, handles a gzipped body, extracts heading', async (t) => {
  let seen;
  const s = http.createServer((req, res) => {
    seen = { url: req.url, ae: req.headers['accept-encoding'] };
    if (!/gzip/.test(req.headers['accept-encoding'] ?? '')) { res.writeHead(406); return res.end(); }
    res.writeHead(200, { 'content-type': 'application/xml', 'content-encoding': 'gzip' });
    res.end(zlib.gzipSync(xml));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => { s.closeAllConnections(); s.close(); });
  const url = ecfrUrls.fullXml('2026-12-01', 21, { part: 111 }, `http://127.0.0.1:${s.address().port}`);
  const r = await fetchXml(url);
  assert.match(seen.ae, /gzip/);
  assert.equal(seen.url, '/api/versioner/v1/full/2026-12-01/title-21.xml?part=111');
  assert.equal(sectionHeading(r.xml, '111.1'), '§ 111.1 Who is subject to this part?');
  assert.equal(sectionHeading(r.xml, '111.3'), '§ 111.3 What definitions apply to this part?');
  assert.equal(sectionHeading(r.xml, '999.9'), null);
  assert.equal(r.source, url); assert.match(r.fetchedAt, /T/);
});
