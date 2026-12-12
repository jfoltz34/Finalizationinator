import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { check, pathProblem } from "./check-signoff.mjs";

const load = (n) => JSON.parse(readFileSync(new URL(`./records/${n}.json`, import.meta.url), "utf8"));

test("complete rule-pack record is ready", () => {
  assert.deepEqual(check(load("good-rule-pack-update")), { ready: true, errors: [] });
});

test("bad record lists every blocking issue", () => {
  const { ready, errors } = check(load("bad-sensitive-and-unreviewed"));
  assert.equal(ready, false);
  for (const re of [/base_sha/, /netlify\.toml is on the DENY list/, /not a normalized relative path/, /pdf\.min\.js is 912000 bytes/,
    /total \d+ bytes/, /security-expert verdict/, /rollback plan missing/, /smoke test/, /lead must approve last/])
    assert.ok(errors.some((e) => re.test(e)), `expected ${re}`);
});

test("path rules: deny wins, allow required, traversal rejected", () => {
  assert.equal(pathProblem("docs/x.md"), null);
  assert.equal(pathProblem("data/rules/jp.json"), null);
  assert.match(pathProblem("public/sw.js"), /DENY/);
  assert.match(pathProblem("src/.env.local"), /DENY/);
  assert.match(pathProblem("public/_headers"), /DENY/);
  assert.match(pathProblem("src/app/package.json"), /DENY/);
  assert.match(pathProblem("src/.git/config"), /DENY/);
  assert.match(pathProblem("README.md"), /not on the ALLOW/);
  assert.match(pathProblem("docs/../netlify.toml"), /normalized/);
  assert.match(pathProblem("docs/a b.md"), /characters/);
});

test("rule-pack change needs source, date and human QA lead sign-off", () => {
  const r = load("good-rule-pack-update"); delete r.regulatory.qa_lead_signoff; r.regulatory.last_verified = "";
  const { errors } = check(r);
  assert.ok(errors.includes("rule-pack change without human QA lead sign-off"));
  assert.ok(errors.includes("rule-pack change without last_verified date"));
});
