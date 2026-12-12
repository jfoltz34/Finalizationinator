// Validates rule-pack requirement entries with Ajv (draft 2020-12) + ajv-formats.
// Run: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv); // without this, "format" is only an annotation and "12/12/2026" would pass
const validate = ajv.compile(load('./requirement.schema.json'));

for (const f of ['eu-e171-capsule-shell.json', 'jp-additive-positive-list.json']) {
  test(`valid: ${f}`, () => {
    const ok = validate(load(`./${f}`));
    assert.equal(ok, true, JSON.stringify(validate.errors, null, 2));
  });
}

const expected = {
  'verified-without-date.json': ['/last_verified'],
  'verified-without-signoff.json': ['/verified_by'],
  'http-source-and-bad-form.json': ['/applies_to/0', '/source'],
  'extra-property-and-bad-date.json': ['/id', '/last_verified', ''],
};
for (const f of readdirSync(new URL('./invalid/', import.meta.url))) {
  test(`rejected: ${f}`, () => {
    assert.equal(validate(load(`./invalid/${f}`)), false);
    const paths = new Set(validate.errors.map((e) => e.instancePath));
    for (const p of expected[f]) assert.ok(paths.has(p), `${f}: expected error at "${p}", got ${[...paths]}`);
    console.log(f, validate.errors.map((e) => `${e.instancePath || '(root)'} ${e.message}`).join(' | '));
  });
}
