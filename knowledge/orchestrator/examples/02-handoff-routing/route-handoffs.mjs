#!/usr/bin/env node
// Routes the NEEDS lines from expert hand-off blocks (skill handoff-protocol) and checks each block.
// Usage: node route-handoffs.mjs <handoffs.md> [--agents-dir .claude/agents]
// Prints one routing decision per NEEDS line, grouped by target. Exit 0 = OK, 1 = problems found.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";

const REQUIRED = ["STATUS", "SUMMARY", "CHANGED", "DECISIONS", "NEEDS", "RISKS"];
const STATUSES = new Set(["done", "blocked", "partial"]);
// Paths that change only in a reviewed session (CLAUDE.md "Rules for everyone", docs/07 §4).
const SENSITIVE = /^(\.claude\/|netlify\/|netlify\.toml$|\.github\/|scripts\/|package(-lock)?\.json$|public\/sw\.js$)/;
const SECRET = /(github_pat_[A-Za-z0-9_]{10,}|ghp_[A-Za-z0-9]{20,}|sk-ant-[A-Za-z0-9_-]{20,})/;
// Words that mean the human lead, not an agent.
const LEAD = new Set(["lead", "the lead", "project lead", "human", "qa lead"]);

export function parseBlocks(text) {
  return text.split(/^---\s*$/m).map((s) => s.trim()).filter((s) => /^AGENT:/m.test(s)).map((raw) => {
    const fields = {}; let cur = null;
    for (const line of raw.split("\n")) {
      const m = line.match(/^([A-Z]+):\s?(.*)$/);
      if (m) { cur = m[1]; fields[cur] = m[2].trim() ? [m[2].trim()] : []; }
      else if (cur && line.trim()) fields[cur].push(line.trim());
    }
    return { agent: fields.AGENT?.[0], fields, raw };
  });
}

export function route(blocks, agents) {
  const problems = [], routes = [];
  for (const b of blocks) {
    const who = b.agent ?? "?";
    for (const k of REQUIRED) if (!(k in b.fields)) problems.push(`${who}: missing ${k}`);
    const status = b.fields.STATUS?.[0];
    if (status && !STATUSES.has(status)) problems.push(`${who}: STATUS "${status}" is not done|blocked|partial`);
    if (SECRET.test(b.raw)) problems.push(`${who}: block contains something that looks like a token; drop it and tell the lead to rotate it`);
    for (const p of (b.fields.CHANGED ?? []).join(",").split(/[,\s]+/).filter(Boolean)) {
      if (SENSITIVE.test(p)) routes.push({ from: who, to: "security-expert", what: `review ${p} (changed by ${who}; sensitive path, reviewed session only)`, kind: "review" });
    }
    for (const line of b.fields.NEEDS ?? []) {
      const m = line.replace(/^-\s*/, "").match(/^([^:]+):\s*(.+)$/);
      if (!m) { if (!/^none$/i.test(line.replace(/^-\s*/, ""))) problems.push(`${who}: NEEDS line not "<agent>: <what>": ${line}`); continue; }
      const target = m[1].trim(), what = m[2].trim();
      if (LEAD.has(target.toLowerCase())) routes.push({ from: who, to: "lead", what, kind: "decision" });
      else if (target === who) routes.push({ from: who, to: who, what, kind: "follow-up" });
      else if (!agents.has(target)) problems.push(`${who}: NEEDS names unknown agent "${target}" (${what}); fix the name before routing`);
      else routes.push({ from: who, to: target, what, kind: "task" });
    }
    if (status === "partial" || status === "blocked") routes.push({ from: who, to: "lead", what: `${who} returned ${status}: ${b.fields.SUMMARY?.[0] ?? ""}`, kind: "decision" });
  }
  return { problems, routes };
}

function loadAgents(dir) {
  return existsSync(dir) ? new Set(readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => basename(f, ".md"))) : new Set();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file) { console.error("usage: node route-handoffs.mjs <handoffs.md> [--agents-dir dir]"); process.exit(2); }
  const i = process.argv.indexOf("--agents-dir");
  const agents = loadAgents(i > 0 ? process.argv[i + 1] : ".claude/agents");
  const { problems, routes } = route(parseBlocks(readFileSync(file, "utf8")), agents);
  const byTarget = Map.groupBy(routes, (r) => r.to);
  for (const [to, rs] of byTarget) {
    console.log(`\n-> ${to}`);
    for (const r of rs) console.log(`   [${r.kind}] from ${r.from}: ${r.what}`);
  }
  for (const p of problems) console.log(`PROBLEM ${p}`);
  console.log(`\n${routes.length} routes, ${problems.length} problems`);
  process.exit(problems.length ? 1 : 0);
}
