#!/usr/bin/env node
// Checks an Approve sign-off record before the orchestrator tells the lead "ready to Approve".
// Approve commits straight to main (ADR-001), so this record is the last gate before production.
// Usage: node check-signoff.mjs <record.json>   Exit 0 = ready, 1 = not ready, 2 = bad input.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Same lists as docs/07-agent-console-security.md §4 (keep in sync).
const ALLOW = ["data/rules/**", "src/**", "public/**", "docs/**", "tests/**"];
const DENY = [".github/**", ".claude/**", "netlify.toml", "netlify/**", "scripts/**", "package.json",
  "package-lock.json", "**/package.json", "**/.env*", "**/*.pem", "**/*.key", "public/sw.js",
  "public/_headers", "public/_redirects", "**/.git", "**/.git/**"];
const LIMITS = { files: 10, fileBytes: 200 * 1024, totalBytes: 500 * 1024 };

const toRe = (g) => new RegExp("^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&")
  .replace(/\*\*\//g, "\u0000").replace(/\*\*/g, "\u0001").replace(/\*/g, "[^/]*")
  .replace(/\u0000/g, "(?:.*/)?").replace(/\u0001/g, ".*") + "$");
const matches = (p, globs) => globs.some((g) => toRe(g).test(p));

export function pathProblem(p) {
  if (typeof p !== "string" || !/^[A-Za-z0-9._/-]+$/.test(p)) return "has characters outside [A-Za-z0-9._/-]";
  if (p.startsWith("/") || p.includes("//") || p.split("/").some((s) => s === ".." || s === ".")) return "is not a normalized relative path";
  if (matches(p, DENY)) return "is on the DENY list (reviewed session only, never Console Approve)";
  if (!matches(p, ALLOW)) return "is not on the ALLOW list";
  return null;
}

export function check(r) {
  const errors = [];
  const t = (s) => Date.parse(s);
  if (!/^[0-9a-f]{40}$/.test(r.base_sha ?? "")) errors.push("base_sha must be a full commit SHA (the commit uses force:false against it)");
  const files = r.files ?? [];
  if (!files.length) errors.push("no files");
  if (files.length > LIMITS.files) errors.push(`${files.length} files > ${LIMITS.files}`);
  let total = 0;
  for (const f of files) {
    const why = pathProblem(f.path); if (why) errors.push(`${f.path} ${why}`);
    if (f.bytes > LIMITS.fileBytes) errors.push(`${f.path} is ${f.bytes} bytes > ${LIMITS.fileBytes}`);
    total += f.bytes ?? 0;
  }
  if (total > LIMITS.totalBytes) errors.push(`total ${total} bytes > ${LIMITS.totalBytes}`);

  const review = (a) => (r.reviews ?? []).find((x) => x.agent === a);
  const sec = review("security-expert"), qa = review("qa-engineer");
  if (sec?.verdict !== "approve") errors.push("security-expert verdict is missing or not approve");
  if (qa?.verdict !== "pass") errors.push("qa-engineer sign-off is missing or not pass");
  if (files.some((f) => f.path.startsWith("data/rules/"))) {
    const g = r.regulatory ?? {};
    if (!g.sources?.length) errors.push("rule-pack change without sources");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(g.last_verified ?? "")) errors.push("rule-pack change without last_verified date");
    if (!g.qa_lead_signoff) errors.push("rule-pack change without human QA lead sign-off");
  }
  if (!r.rollback?.instant || !r.rollback?.then) errors.push("rollback plan missing (instant Netlify rollback + git revert)");
  if (!r.smoke_test?.length) errors.push("no post-deploy smoke test listed");

  const la = r.lead_approval;
  if (la?.approved) {
    const last = Math.max(...[sec, qa].filter(Boolean).map((x) => t(x.at)));
    if (!(t(la.at) > last)) errors.push("lead approval is dated before the reviews finished; the lead must approve last");
  }
  return { ready: errors.length === 0, errors };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = process.argv[2];
  if (!f) { console.error("usage: node check-signoff.mjs <record.json>"); process.exit(2); }
  const { ready, errors } = check(JSON.parse(readFileSync(f, "utf8")));
  for (const e of errors) console.log(`BLOCK ${e}`);
  console.log(ready ? "READY: present to the lead for Approve" : `NOT READY: ${errors.length} blocking issue(s)`);
  process.exit(ready ? 0 : 1);
}
