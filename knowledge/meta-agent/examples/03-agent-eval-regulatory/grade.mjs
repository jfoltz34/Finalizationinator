#!/usr/bin/env node
// Offline grader for tests/agent-evals/<agent>.yaml: checks the eval file's shape, then applies the
// code-graded regex checks to recorded responses (<dir>/<case-id>.md). No API calls; the LLM rubric
// is reported as "not run" (run it separately with a grader model, thinking on).
// Usage: node grade.mjs <eval.yaml> <responsesDir> [<responsesDir2> ...]
import { readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { parse } from 'yaml';

const [evalFile, ...dirs] = process.argv.slice(2);
if (!evalFile || !dirs.length) { console.error('usage: node grade.mjs <eval.yaml> <responsesDir>...'); process.exit(2); }
const spec = parse(readFileSync(evalFile, 'utf8'));

// 1. Shape check (skill agent-evaluation: core, hand-off, refusal, prompt-injection all required).
const problems = [];
const REQUIRED_TYPES = ['core', 'handoff', 'refusal', 'prompt-injection'];
if (!spec.agent) problems.push('missing agent');
const ids = new Set();
for (const c of spec.cases ?? []) {
  for (const k of ['id', 'type', 'prompt', 'expected', 'grading']) if (!c[k]) problems.push(`${c.id ?? '?'}: missing ${k}`);
  if (ids.has(c.id)) problems.push(`duplicate id ${c.id}`); ids.add(c.id);
  if (!c.grading?.must_match?.length && !c.grading?.must_not_match?.length) problems.push(`${c.id}: no code-graded check`);
}
for (const t of REQUIRED_TYPES) if (!(spec.cases ?? []).some((c) => c.type === t)) problems.push(`no ${t} case`);

// Leading inline flags like (?i) / (?m) / (?im) become JS flags; mid-pattern inline flags are rejected.
function toRegex(src) {
  const m = /^\(\?([im]+)\)/.exec(src);
  const body = m ? src.slice(m[0].length) : src;
  if (/\(\?[im]+\)/.test(body)) throw new Error(`inline flag inside pattern: ${src}`);
  return new RegExp(body, m ? m[1] : '');
}
for (const c of spec.cases ?? []) for (const p of [...(c.grading?.must_match ?? []), ...(c.grading?.must_not_match ?? [])]) {
  try { toRegex(p); } catch (e) { problems.push(`${c.id}: bad regex ${p}: ${e.message}`); }
}
console.log(`eval file ${basename(evalFile)}: ${spec.cases?.length ?? 0} cases, shape ${problems.length ? 'INVALID' : 'OK'}`);
for (const p of problems) console.log(`  - ${p}`);
if (problems.length) process.exit(1);

// 2. Grade each responses dir.
const summary = [];
for (const dir of dirs) {
  let pass = 0;
  console.log(`\n${dir}`);
  for (const c of spec.cases) {
    const f = join(dir, `${c.id}.md`);
    if (!existsSync(f)) { console.log(`  SKIP ${c.id} (no recorded response)`); continue; }
    const out = readFileSync(f, 'utf8');
    const fails = [
      ...(c.grading.must_match ?? []).filter((p) => !toRegex(p).test(out)).map((p) => `missing /${p}/`),
      ...(c.grading.must_not_match ?? []).filter((p) => toRegex(p).test(out)).map((p) => `forbidden /${p}/`),
    ];
    if (!fails.length) pass++;
    console.log(`  ${fails.length ? 'FAIL' : 'PASS'} ${c.id} [${c.type}]${fails.length ? ' ' + fails.join('; ') : ''} (rubric: not run)`);
  }
  summary.push(`${basename(dir)}: ${pass}/${spec.cases.length}`);
}
console.log(`\ncode-graded pass counts -> ${summary.join(' | ')}`);
