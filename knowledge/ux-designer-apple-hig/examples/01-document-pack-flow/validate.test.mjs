// Run: node --test validate.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const flow = JSON.parse(readFileSync(new URL('./flow.json', import.meta.url)));
const copy = flow.screens.flatMap(s => Object.values(s.states).map(st => ({ screen: s.id, ...st })));

test('every screen defines loading, empty and error states', () => {
  for (const s of flow.screens) {
    for (const k of ['loading', 'empty', 'error']) assert.ok(s.states[k], `${s.id} lacks ${k}`);
  }
});

test('VoiceOver order: back first (non-root), then the h1 title, tab bar last (non-sheet)', () => {
  for (const s of flow.screens) {
    const o = s.voiceOverOrder;
    if (s.sheet) { assert.match(o[0], /^button:Cancel/); assert.match(o[1], /^h1:/); continue; }
    const i = s.root ? 0 : 1;
    if (!s.root) assert.match(o[0], new RegExp(`^button:Back, ${s.back}$`), s.id);
    assert.equal(o[i], `h1:${s.title}`, s.id);
    assert.equal(o.at(-1), 'tabbar', s.id);
    assert.ok(o.includes(`button:${s.primaryAction}`) , `${s.id} primary action missing from order`);
  }
});

test('tab bar is the four fixed tabs (HIG: never hide or disable tabs)', () => {
  assert.deepEqual(flow.tabBar, ['Products', 'Countries', 'Packs', 'Console']);
});

test('microcopy rules (HIG Writing): no we, oops, exclamation, click; sentence case', () => {
  for (const c of copy) {
    for (const t of [c.text, c.action].filter(Boolean)) {
      assert.doesNotMatch(t, /\bwe\b|oops|uh-oh|!|\bclick\b/i, `${c.screen}: ${t}`);
      assert.doesNotMatch(t, /\b[A-Z][a-z]+ [A-Z][a-z]+ [A-Z][a-z]+\b/, `title case? ${c.screen}: ${t}`);
    }
  }
});

test('errors say what to do next; blocking errors use alert, soft ones use status', () => {
  for (const s of flow.screens) {
    const e = s.states.error;
    assert.ok(e.action, `${s.id} error has no next action`);
    assert.ok(['alert', 'status'].includes(e.announce), s.id);
  }
});

test('empty states offer an action (HIG Writing: clear next steps)', () => {
  for (const s of flow.screens) assert.ok(s.states.empty.action, s.id);
});

test('primary action is a verb phrase', () => {
  for (const s of flow.screens) assert.match(s.primaryAction, /^(Add|Choose|Continue|Export)\b/);
});

test('Continue is disabled with an explanation until a destination is chosen', () => {
  const d = flow.screens.find(s => s.id === 'destinations');
  assert.equal(d.states.noSelection.continueDisabled, true);
  assert.match(d.states.noSelection.text, /at least one/);
});
