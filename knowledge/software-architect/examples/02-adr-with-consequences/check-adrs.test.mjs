import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkAdrs } from "./check-adrs.mjs";

test("the draft ADR follows the project format", () => {
  assert.deepEqual(checkAdrs(readFileSync(new URL("./ADR-004-draft.md", import.meta.url), "utf8"), { startAt: 4 }), []);
});

test("bad entries are reported", () => {
  const md = "## ADR-001: Good (2026-12-11)\n**Decision:** x\n\n**Consequences**\n- y\n\n## ADR-003: No date\n**Decision:** z\n";
  assert.deepEqual(checkAdrs(md), [
    "ADR-003: heading needs a date \"(YYYY-MM-DD)\"",
    "ADR-003: missing **Consequences**",
    "ADR-003: expected ADR-002",
  ]);
});
