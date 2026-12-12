#!/usr/bin/env node
// Validate .claude/agents/*.md, .claude/skills/*/SKILL.md and docs/expert-roster.md stay in sync.
// Usage: node validate-agents.mjs [repoRoot]   (exit 0 = no errors, 1 = errors; warnings never fail)
// Rules come from code.claude.com/docs/en/sub-agents, /skills and the Agent Skills spec
// (see knowledge/meta-agent/docs/01..03).
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { parse } from 'yaml';

const root = resolve(process.argv[2] ?? '.');
const errors = [];
const warnings = [];
const err = (f, m) => errors.push(`${f}: ${m}`);
const warn = (f, m) => warnings.push(`${f}: ${m}`);

const MODELS = new Set(['opus', 'sonnet', 'haiku', 'fable', 'inherit']);
const MODEL_ID = /^claude-[a-z0-9-]+$/; // full IDs such as claude-opus-5-5
const COLORS = new Set(['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan']);
const EFFORT = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
const MEMORY = new Set(['user', 'project', 'local']);
// Documented subagent fields + our Console-only `personality`. Anything else is silently ignored
// by Claude Code, so we flag it (a typo like `skill:` would otherwise fail quietly).
const AGENT_FIELDS = new Set([
  'name', 'description', 'tools', 'disallowedTools', 'model', 'permissionMode', 'maxTurns',
  'autoCompactWindow', 'skills', 'mcpServers', 'hooks', 'memory', 'background', 'omitClaudeMd',
  'effort', 'isolation', 'color', 'initialPrompt', 'experimental', 'personality',
]);
const SKILL_FIELDS = new Set([
  'name', 'description', 'when_to_use', 'argument-hint', 'arguments', 'disable-model-invocation',
  'user-invocable', 'allowed-tools', 'disallowed-tools', 'model', 'effort', 'context', 'agent',
  'background', 'hooks', 'paths', 'shell', 'metadata', 'license', 'compatibility',
]);
const CONSOLE_FIELDS = ['name', 'description', 'model', 'personality', 'skills']; // Agent Console reads these
const MAX_PRELOADED_SKILLS = 32;

function frontMatter(file) {
  const text = readFileSync(file, 'utf8');
  if (!text.startsWith('---\n')) return { error: 'front matter must start on line 1 with ---' };
  const end = text.indexOf('\n---', 4);
  if (end < 0) return { error: 'front matter has no closing ---' };
  try {
    return { data: parse(text.slice(4, end)) ?? {}, body: text.slice(end + 4), lines: text.split('\n').length };
  } catch (e) {
    return { error: `YAML does not parse: ${e.message.split('\n')[0]}` };
  }
}
const asList = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);

// ---- skills ----
const skillDir = join(root, '.claude/skills');
const skills = new Map(); // id -> front matter
for (const id of existsSync(skillDir) ? readdirSync(skillDir) : []) {
  const f = join(skillDir, id, 'SKILL.md');
  const rel = `.claude/skills/${id}/SKILL.md`;
  if (!statSync(join(skillDir, id)).isDirectory()) continue;
  if (!existsSync(f)) { err(rel, 'missing SKILL.md'); continue; }
  const fm = frontMatter(f);
  if (fm.error) { err(rel, fm.error); continue; }
  const d = fm.data;
  skills.set(id, d);
  for (const k of Object.keys(d)) if (!SKILL_FIELDS.has(k)) warn(rel, `unknown field "${k}" (silently ignored)`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || id.length > 64) err(rel, `folder name "${id}" breaks Agent Skills naming (a-z0-9, single hyphens, <=64)`);
  if (d.name !== undefined && d.name !== id) err(rel, `name "${d.name}" must match folder "${id}"`);
  if (typeof d.description !== 'string' || !d.description.trim()) err(rel, 'description is required');
  else {
    const n = d.description.length + (d.when_to_use?.length ?? 0);
    if (n > 1536) err(rel, `description + when_to_use is ${n} chars (> 1536, truncated in listing)`);
    if (d.description.length > 1024) warn(rel, `description ${d.description.length} chars exceeds the Agent Skills spec max 1024`);
  }
  if (d['disable-model-invocation'] === true) warn(rel, 'disable-model-invocation: true -> cannot be preloaded by any agent');
  if (fm.lines > 500) err(rel, `${fm.lines} lines (> 500); move detail to sibling files`);
}

// ---- agents ----
const agentDir = join(root, '.claude/agents');
const agents = new Map(); // name -> front matter
const usedSkills = new Set();
for (const file of readdirSync(agentDir).filter((f) => f.endsWith('.md')).sort()) {
  const rel = `.claude/agents/${file}`;
  const fm = frontMatter(join(agentDir, file));
  if (fm.error) { err(rel, fm.error); continue; }
  const d = fm.data;
  for (const k of Object.keys(d)) if (!AGENT_FIELDS.has(k)) warn(rel, `unknown field "${k}" (silently ignored by Claude Code)`);
  for (const k of CONSOLE_FIELDS) if (d[k] === undefined || d[k] === '') err(rel, `missing "${k}" (required by the web Agent Console)`);
  if (typeof d.name === 'string') {
    if (d.name.includes(':') || d.name.startsWith('-') || d.name.length > 256) err(rel, `invalid name "${d.name}"`);
    if (agents.has(d.name)) err(rel, `duplicate name "${d.name}"`);
    if (basename(file, '.md') !== d.name) warn(rel, `file name differs from name "${d.name}"`);
    agents.set(d.name, d);
  }
  if (d.model !== undefined && !MODELS.has(d.model) && !MODEL_ID.test(d.model)) err(rel, `invalid model "${d.model}"`);
  if (d.color !== undefined && !COLORS.has(d.color)) err(rel, `invalid color "${d.color}"`);
  if (d.effort !== undefined && !EFFORT.has(d.effort)) err(rel, `invalid effort "${d.effort}"`);
  if (d.memory !== undefined && !MEMORY.has(d.memory)) err(rel, `invalid memory "${d.memory}"`);
  const sk = asList(d.skills);
  if (d.skills !== undefined && !Array.isArray(d.skills)) warn(rel, 'skills should be a YAML list');
  if (new Set(sk).size !== sk.length) warn(rel, 'duplicate entries in skills');
  if (new Set(sk).size > MAX_PRELOADED_SKILLS) err(rel, `${new Set(sk).size} skills; only the first ${MAX_PRELOADED_SKILLS} are preloaded`);
  for (const s of sk) {
    usedSkills.add(s);
    if (!skills.has(s)) err(rel, `skills entry "${s}" has no .claude/skills/${s}/SKILL.md`);
  }
  // Team rule: experts cannot spawn agents (hand-offs go through orchestrator).
  if (d.name !== 'orchestrator') {
    const denied = asList(d.disallowedTools);
    if (!denied.includes('Agent')) err(rel, 'experts must have disallowedTools: Agent');
    if (asList(d.tools).some((t) => t === 'Agent' || t.startsWith('Agent('))) err(rel, 'experts must not list Agent in tools');
  }
  if (!fm.body.trim()) err(rel, 'empty body (system prompt)');
}
for (const id of skills.keys()) if (!usedSkills.has(id)) err(`.claude/skills/${id}`, 'orphan skill: no agent lists it');

// ---- roster docs/expert-roster.md ----
const rosterFile = join(root, 'docs/expert-roster.md');
if (!existsSync(rosterFile)) err('docs/expert-roster.md', 'missing');
else {
  const md = readFileSync(rosterFile, 'utf8');
  const codes = new Map(); // ORC -> orchestrator
  for (const m of md.matchAll(/\*\*([A-Z]+)\*\* ([a-z-]+)/g)) codes.set(m[1], m[2]);
  // §1: agent table rows "| n | `name` | ... |" -> model column check (warning: roster is a suggestion)
  for (const m of md.matchAll(/^\| *\d+ *\| *`([a-z-]+)` *\|(.*)$/gm)) {
    const name = m[1];
    if (!agents.has(name)) { err('docs/expert-roster.md §1', `agent "${name}" has no .claude/agents file`); continue; }
    const cells = m[2].split('|').map((c) => c.trim());
    const model = cells.find((c) => MODELS.has(c));
    if (!model) warn('docs/expert-roster.md §1', `row for "${name}" has no model cell (table columns misaligned?)`);
    else if (model !== agents.get(name).model) warn('docs/expert-roster.md §1', `"${name}" model is ${model} in roster but ${agents.get(name).model} in agent file`);
  }
  // §4: skill map
  const s4 = md.split(/^## 4\./m)[1];
  if (!s4) err('docs/expert-roster.md', 'no "## 4." skill-ID section');
  else {
    const rosterSkills = new Set();
    for (const m of s4.matchAll(/^\| *`([a-z0-9-]+)` *\| *([^|]+)\|/gm)) {
      const id = m[1];
      rosterSkills.add(id);
      if (!skills.has(id)) err('docs/expert-roster.md §4', `skill "${id}" has no folder`);
      const cell = m[2].trim();
      const expected = /^all agents$/i.test(cell)
        ? [...agents.keys()]
        : cell.split(',').map((c) => c.trim()).map((c) => codes.get(c) ?? `?${c}`);
      for (const a of expected) {
        if (a.startsWith('?')) { err('docs/expert-roster.md §4', `unknown short code ${a.slice(1)} for "${id}"`); continue; }
        if (!asList(agents.get(a)?.skills).includes(id)) err('docs/expert-roster.md §4', `roster says ${a} has "${id}" but its skills: list does not`);
      }
      for (const [a, d] of agents) if (asList(d.skills).includes(id) && !expected.includes(a)) err('docs/expert-roster.md §4', `${a} lists "${id}" but the roster row does not`);
    }
    for (const id of skills.keys()) if (!rosterSkills.has(id)) err('docs/expert-roster.md §4', `skill folder "${id}" missing from the table`);
  }
}

console.log(`agents: ${agents.size}, skills: ${skills.size}`);
for (const w of warnings) console.log(`WARN  ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
console.log(errors.length ? `FAIL: ${errors.length} error(s), ${warnings.length} warning(s)` : `OK: 0 errors, ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
