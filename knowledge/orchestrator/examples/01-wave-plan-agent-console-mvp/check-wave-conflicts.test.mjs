// Run: node --test knowledge/orchestrator/examples/01-wave-plan-agent-console-mvp/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { globsOverlap, checkPlan } from "./check-wave-conflicts.mjs";

const load = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const AGENTS = new Set(["orchestrator", "meta-agent", "software-architect", "api-integration-expert", "pwa-mobile-expert",
  "security-expert", "agent-console-engineer", "ui-designer-apple-liquid-glass", "ux-designer-apple-hig",
  "ui-designer-android-material", "ux-designer-android-material", "qa-engineer", "netlify-engineer",
  "regulatory-affairs-specialist", "frontend-engineer"]);

test("glob overlap", () => {
  assert.equal(globsOverlap("package.json", "package.json"), true);
  assert.equal(globsOverlap("tests/**", "tests/contract/a.test.ts"), true);
  assert.equal(globsOverlap("src/console/**", "src/console/job-runner.ts"), true);
  assert.equal(globsOverlap("public/**", "public/sw.js"), true);
  assert.equal(globsOverlap("schemas/*.schema.json", "schemas/job.schema.json"), true);
  assert.equal(globsOverlap("src/styles/tokens/ios.css", "src/styles/tokens/android.css"), false);
  assert.equal(globsOverlap("tests/setup/**", "tests/contract/**"), false);
  assert.equal(globsOverlap("**/.env*", "netlify/.env.production"), true);
});

test("secret files are never planned", () => {
  const r = checkPlan({ waves: [{ tasks: [{ id: "S", owner: "netlify-engineer", writes: ["netlify/.env.production"], reviewers: ["security-expert"] }] }] });
  assert.match(r.errors.join("\n"), /never write secret files/);
  assert.equal(globsOverlap("docs/**", "netlify.toml"), false);
});

test("rejects absolute and traversal paths", () => {
  const r = checkPlan({ waves: [{ tasks: [{ id: "A", owner: "qa-engineer", writes: ["../etc/passwd"], reviewers: [] }] }] });
  assert.match(r.errors.join("\n"), /repo-relative/);
});

test("final Agent Console MVP plan passes", () => {
  const r = checkPlan(load("./wave-plan.json"), { agents: AGENTS });
  assert.deepEqual(r.errors, []);
  assert.ok(r.notes.some((n) => n.includes("public/sw.js")));
});

test("draft plan is caught", () => {
  const r = checkPlan(load("./wave-plan.draft-with-conflicts.json"), { agents: AGENTS });
  const all = r.errors.join("\n");
  assert.match(all, /T1 \(software-architect\) and T2 \(security-expert\) both write docs\/README\.md/);
  assert.match(all, /T7 \(netlify-engineer\) and T8 \(qa-engineer\) both write package\.json/);
  assert.match(all, /T8 .* and T12 .* tests\/\*\* ~ tests\/contract\/\*\*/);
  assert.match(all, /T12: depends on T1, which is not in an earlier wave/);
  assert.match(all, /T8: writes security-sensitive package\.json but security-expert is not a reviewer/);
  assert.match(all, /T9: writes security-sensitive netlify\/functions\/\*\*/);
  assert.match(all, /T11 \(pwa-mobile-expert\) and T10 \(frontend-engineer\) both write public\/\*\* ~ public\/console\/index\.html/);
  assert.match(all, /T11: writes security-sensitive public\/\*\*/);
  assert.ok(r.warnings.some((w) => w.includes("qa-engineer owns T8 and T12")));
});

test("unknown owner is an error", () => {
  const r = checkPlan({ waves: [{ tasks: [{ id: "X", owner: "devops", writes: [] }] }] }, { agents: AGENTS });
  assert.match(r.errors[0], /unknown owner "devops"/);
});
