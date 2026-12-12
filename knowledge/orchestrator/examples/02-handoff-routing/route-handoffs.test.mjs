import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBlocks, route } from "./route-handoffs.mjs";

const AGENTS = new Set(["orchestrator", "meta-agent", "security-expert", "agent-console-engineer", "netlify-engineer",
  "ux-designer-apple-hig", "frontend-engineer", "qa-engineer", "pwa-mobile-expert", "ui-designer-apple-liquid-glass"]);
const sample = readFileSync(new URL("./handoffs.md", import.meta.url), "utf8");

test("parses every block with all six fields", () => {
  const blocks = parseBlocks(sample);
  assert.equal(blocks.length, 4);
  assert.deepEqual(blocks.map((b) => b.agent), ["netlify-engineer", "ui-designer-apple-liquid-glass", "frontend-engineer", "qa-engineer"]);
  assert.equal(blocks[0].fields.NEEDS.length, 3);
});

test("routes NEEDS to the named agents and lead decisions to the lead", () => {
  const { routes } = route(parseBlocks(sample), AGENTS);
  const to = (t) => routes.filter((r) => r.to === t).map((r) => r.what);
  assert.equal(to("security-expert").length, 3); // 2 NEEDS + review of a .claude/ path
  assert.ok(to("security-expert").some((w) => w.startsWith("review .claude/skills/frontend-engineering")));
  assert.ok(to("lead").some((w) => /real-device/.test(w)));
  assert.ok(to("lead").some((w) => /returned partial/.test(w)));
  assert.equal(routes.find((r) => r.to === "netlify-engineer" && r.from === "netlify-engineer").kind, "follow-up");
});

test("unknown agent names are problems, not silent drops", () => {
  const { problems } = route(parseBlocks(sample), AGENTS);
  assert.deepEqual(problems, ['qa-engineer: NEEDS names unknown agent "pwa-expert" (review offline test against the real sw.js); fix the name before routing']);
});

test("missing fields, bad status and pasted tokens are flagged", () => {
  const bad = `---\nAGENT: meta-agent\nSTATUS: finished\nSUMMARY: x\nNEEDS:\n- security-expert: token github_pat_ABCDEFGHIJ0123456789 found\n---`;
  const { problems } = route(parseBlocks(bad), AGENTS);
  assert.ok(problems.includes("meta-agent: missing CHANGED"));
  assert.ok(problems.includes("meta-agent: missing RISKS"));
  assert.ok(problems.some((p) => /STATUS "finished"/.test(p)));
  assert.ok(problems.some((p) => /looks like a token/.test(p)));
});
