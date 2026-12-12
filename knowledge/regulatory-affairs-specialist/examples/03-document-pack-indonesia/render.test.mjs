import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from './render.mjs';

const pack = JSON.parse(readFileSync(new URL('./id-document-pack.json', import.meta.url), 'utf8'));
const md = render(pack);

test('every unverified item is stamped', () => {
  const rows = md.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Document'));
  assert.equal(rows.length, pack.items.length);
  for (const r of rows) assert.match(r, /NEEDS VERIFICATION/);
});
test('every item carries a source', () => {
  for (const i of pack.items) assert.ok(i.source && i.source.length > 5, i.id);
});
test('disclaimer and open-item count are printed', () => {
  assert.match(md, /not legal advice/);
  assert.match(md, /Open items: 8 of 12/);
});
test('halal certificate is required for a bovine-gelatin gummy to Indonesia', () => {
  assert.ok(pack.items.some((i) => i.id === 'halal-certificate'));
});
test('pipes in text cannot break the table', () => {
  const out = render({ ...pack, items: [{ ...pack.items[0], document: 'a | b' }] });
  assert.match(out, /a \\\| b/);
});
