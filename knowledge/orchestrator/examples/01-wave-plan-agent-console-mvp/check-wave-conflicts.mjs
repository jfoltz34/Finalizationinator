#!/usr/bin/env node
// Checks an orchestrator wave plan before dispatch.
// Usage: node check-wave-conflicts.mjs <plan.json> [--agents-dir .claude/agents]
// Exit 0 = OK (warnings allowed), 1 = errors, 2 = bad input.
// Plan shape: { waves: [ { wave: 1, tasks: [ { id, owner, writes: [glob], depends_on: [id], reviewers: [agent] } ] } ] }
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

// Paths that only change in a reviewed session (never via Console Approve) and need security-expert.
// Taken from docs/07-agent-console-security.md §4 DENY list and CLAUDE.md "Rules for everyone".
export const SENSITIVE = [
  ".claude/**", "netlify/**", "netlify.toml", ".github/**", "scripts/**",
  "package.json", "package-lock.json", "public/sw.js",
];
// Files no task may ever write (secrets live only in Netlify env vars).
const SECRET_FILE = /(^|\/)(\.env[^/]*|[^/]*\.(pem|key))$/;

const hasWild = (s) => /[*?]/.test(s);
const segRegex = (seg) =>
  new RegExp("^" + seg.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]") + "$");

// Can one path segment match both patterns? Conservative: unsure means "yes".
function segOverlap(a, b) {
  if (!hasWild(a) && !hasWild(b)) return a === b;
  if (!hasWild(b)) return segRegex(a).test(b);
  if (!hasWild(a)) return segRegex(b).test(a);
  const pre = (s) => s.split(/[*?]/)[0];
  const suf = (s) => s.split(/[*?]/).pop();
  const [pa, pb, sa, sb] = [pre(a), pre(b), suf(a), suf(b)];
  return (pa.startsWith(pb) || pb.startsWith(pa)) && (sa.endsWith(sb) || sb.endsWith(sa));
}

// True if some repo path could match both globs (supports *, ?, **).
export function globsOverlap(a, b) {
  const A = normalize(a).split("/"), B = normalize(b).split("/");
  const memo = new Map();
  const ov = (i, j) => {
    const k = i + "," + j;
    if (memo.has(k)) return memo.get(k);
    let r;
    if (i === A.length && j === B.length) r = true;
    else if (A[i] === "**") r = ov(i + 1, j) || (j < B.length && ov(i, j + 1));
    else if (B[j] === "**") r = ov(i, j + 1) || (i < A.length && ov(i + 1, j));
    else if (i === A.length || j === B.length) r = false;
    else r = segOverlap(A[i], B[j]) && ov(i + 1, j + 1);
    memo.set(k, r);
    return r;
  };
  return ov(0, 0);
}

function normalize(p) {
  if (typeof p !== "string" || p === "") throw new Error(`bad path: ${JSON.stringify(p)}`);
  if (p.startsWith("/") || p.includes("..") || p.includes("\\")) throw new Error(`path must be repo-relative: ${p}`);
  return p.replace(/^\.\//, "").replace(/\/+$/, "");
}

export function checkPlan(plan, { agents } = {}) {
  const errors = [], warnings = [], notes = [];
  if (!plan || !Array.isArray(plan.waves)) return { errors: ["plan.waves must be an array"], warnings, notes };
  const waveOf = new Map();
  plan.waves.forEach((w, wi) => {
    for (const t of w.tasks ?? []) {
      if (!t.id) { errors.push(`wave ${wi + 1}: task without id`); continue; }
      if (waveOf.has(t.id)) errors.push(`duplicate task id ${t.id}`);
      waveOf.set(t.id, wi);
    }
  });

  plan.waves.forEach((w, wi) => {
    const label = `wave ${w.wave ?? wi + 1}`;
    const tasks = w.tasks ?? [];
    const owners = new Map();
    for (const t of tasks) {
      if (typeof t.owner !== "string" || !t.owner) errors.push(`${t.id}: exactly one owner (string) required`);
      else {
        if (agents && !agents.has(t.owner)) errors.push(`${t.id}: unknown owner "${t.owner}"`);
        if (owners.has(t.owner)) warnings.push(`${label}: ${t.owner} owns ${owners.get(t.owner)} and ${t.id}; merge into one brief or check they share no context`);
        else owners.set(t.owner, t.id);
      }
      for (const r of t.reviewers ?? []) {
        if (agents && !agents.has(r)) errors.push(`${t.id}: unknown reviewer "${r}"`);
        if (r === t.owner) warnings.push(`${t.id}: owner reviews own work`);
      }
      for (const d of t.depends_on ?? []) {
        if (!waveOf.has(d)) errors.push(`${t.id}: depends on unknown task ${d}`);
        else if (waveOf.get(d) >= wi) errors.push(`${t.id}: depends on ${d}, which is not in an earlier wave`);
      }
      let writes = [];
      try { writes = (t.writes ?? []).map(normalize); } catch (e) { errors.push(`${t.id}: ${e.message}`); }
      for (const p of writes) if (SECRET_FILE.test(p)) errors.push(`${t.id}: never write secret files (${p}); secrets live in Netlify env vars`);
      const sens = writes.filter((p) => SENSITIVE.some((s) => globsOverlap(p, s)));
      if (sens.length) {
        if (!(t.reviewers ?? []).includes("security-expert") && t.owner !== "security-expert")
          errors.push(`${t.id}: writes security-sensitive ${sens.join(", ")} but security-expert is not a reviewer`);
        notes.push(`${t.id}: ${sens.join(", ")} is off the Console allow-list: reviewed session + lead commit only`);
      }
    }
    for (let x = 0; x < tasks.length; x++)
      for (let y = x + 1; y < tasks.length; y++)
        for (const p of tasks[x].writes ?? [])
          for (const q of tasks[y].writes ?? []) {
            try {
              if (globsOverlap(p, q)) errors.push(`${label}: ${tasks[x].id} (${tasks[x].owner}) and ${tasks[y].id} (${tasks[y].owner}) both write ${p === q ? p : `${p} ~ ${q}`}`);
            } catch { /* already reported */ }
          }
  });
  return { errors, warnings, notes };
}

export function loadAgents(dir) {
  if (!dir || !existsSync(dir)) return undefined;
  return new Set(readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => basename(f, ".md")));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  const ai = args.indexOf("--agents-dir");
  if (!file) { console.error("usage: check-wave-conflicts.mjs <plan.json> [--agents-dir DIR]"); process.exit(2); }
  let plan;
  try { plan = JSON.parse(readFileSync(file, "utf8")); } catch (e) { console.error(`cannot read plan: ${e.message}`); process.exit(2); }
  const agents = loadAgents(ai >= 0 ? args[ai + 1] : join(process.cwd(), ".claude/agents"));
  const { errors, warnings, notes } = checkPlan(plan, { agents });
  for (const n of notes) console.log(`NOTE  ${n}`);
  for (const w of warnings) console.log(`WARN  ${w}`);
  for (const e of errors) console.log(`ERROR ${e}`);
  const n = plan.waves.reduce((s, w) => s + (w.tasks?.length ?? 0), 0);
  console.log(`${errors.length ? "FAIL" : "OK"}: ${plan.waves.length} waves, ${n} tasks, ${errors.length} errors, ${warnings.length} warnings${agents ? `, owners checked against ${agents.size} agents` : ""}`);
  process.exit(errors.length ? 1 : 0);
}
