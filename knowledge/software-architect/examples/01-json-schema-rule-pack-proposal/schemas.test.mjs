import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { makeAjv, schemas, validateRulePack, validateProposal } from "./validate.mjs";

const sample = (n) => JSON.parse(readFileSync(new URL(`./samples/${n}`, import.meta.url), "utf8"));
const kw = (errors) => new Set(errors.map((e) => `${e.instancePath}:${e.keyword}`));

test("both schemas are valid draft 2020-12 under strict mode", () => {
  const ajv = makeAjv();
  for (const s of Object.values(schemas)) assert.equal(ajv.validateSchema(s), true, JSON.stringify(ajv.errors));
});

test("valid rule pack passes", () => {
  const r = validateRulePack(sample("rule-pack.valid.json"));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test("invalid rule pack fails for each planted fault (allErrors, test-only)", () => {
  const v = makeAjv({ allErrors: true }).compile(schemas.rulePack);
  assert.equal(v(sample("rule-pack.invalid.json")), false);
  const got = kw(v.errors);
  for (const want of [
    "/country:pattern",                       // lower-case code
    "/regulators/0/url:pattern",              // http, not https
    "/last_verified:format",                  // not ISO 8601
    "/requirements/0:required",               // source and last_verified missing
    "/requirements/0:additionalProperties",   // unknown "notes" field
    "/requirements/0/id:pattern",             // not kebab-case
    "/requirements/0/applies_to:uniqueItems", // gummy twice
    "/requirements/0/applies_to/2:enum",      // lozenge is not a dosage form
    "/requirements/0/confidence:enum",
  ]) assert.ok(got.has(want), `expected ${want}; got ${[...got].join(", ")}`);
});

test("duplicate requirement ids are caught by the code check after the schema", () => {
  const d = sample("rule-pack.valid.json");
  d.requirements.push({ ...d.requirements[0] , text: "Second copy of the same id, different text." });
  const r = validateRulePack(d);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].keyword, "uniqueId");
});

test("valid proposal passes", () => {
  const r = validateProposal(sample("proposal.valid.json"));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test("invalid proposal fails for each planted fault", () => {
  const v = makeAjv({ allErrors: true }).compile(schemas.proposal);
  assert.equal(v(sample("proposal.invalid.json")), false);
  const got = kw(v.errors);
  for (const want of [
    "/baseCommit:pattern",          // short SHA
    "/branch:const",                // ADR-001: main only
    "/message:pattern",             // newline = trailer injection
    "/changes/0/path:pattern",      // '..' traversal
    "/changes/0:required",          // update without beforeSha
    "/contentHash:pattern",
    ":required",                    // status committed without commitSha
  ]) assert.ok(got.has(want), `expected ${want}; got ${[...got].join(", ")}`);
});

test("path syntax rule: accepts normal paths, rejects traversal and absolute paths", () => {
  const v = makeAjv().compile({ ...schemas.proposal.$defs.repoPath, $schema: undefined });
  for (const ok of ["data/rules/jp.json", "docs/x.md", "public/icons/a-1.png", "data/.well-known/x"]) assert.equal(v(ok), true, ok);
  for (const bad of ["/etc/passwd", "../x", "data/../x", "data/./x", "data//x", "data\\x", "data/rules/..", "a b"]) assert.equal(v(bad), false, bad);
});

test("more than 10 changes is rejected (docs/07 limit)", () => {
  const p = sample("proposal.valid.json");
  p.changes = Array.from({ length: 11 }, (_, i) => ({ ...p.changes[0], path: `data/rules/x${i}.json` }));
  const r = validateProposal(p);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].keyword, "maxItems");
});

test("standalone (precompiled) validators give the same verdicts", async () => {
  execFileSync(process.execPath, [new URL("./build-standalone.mjs", import.meta.url).pathname]);
  const { rulePack, proposal } = await import("./dist/validators.mjs");
  assert.equal(rulePack(sample("rule-pack.valid.json")), true);
  assert.equal(rulePack(sample("rule-pack.invalid.json")), false);
  assert.equal(proposal(sample("proposal.valid.json")), true);
  assert.equal(proposal(sample("proposal.invalid.json")), false);
});
