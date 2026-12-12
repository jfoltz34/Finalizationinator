import { test } from "node:test";
import assert from "node:assert/strict";
import { commitToMain, CommitError } from "./commit.mjs";
import { startMockGitHub } from "./mock-github.mjs";

const TOKEN = "github_pat_TEST_ONLY_not_a_real_token";
// Same rules as docs/07 §4 (simplified): deny wins, then allow.
const DENY = [/^\.github\//, /^\.claude\//, /^netlify(\/|\.toml$)/, /^scripts\//, /(^|\/)package(-lock)?\.json$/, /^public\/sw\.js$/, /(^|\/)\.env/];
const ALLOW = [/^data\/rules\//, /^src\//, /^public\//, /^docs\//, /^tests\//];
const checkPath = (p) => !/^[A-Za-z0-9._/-]+$/.test(p) || p.split("/").includes("..") ? "bad path"
  : DENY.some((r) => r.test(p)) ? "denied" : ALLOW.some((r) => r.test(p)) ? null : "not allowed";

async function setup(t) {
  const gh = await startMockGitHub({ token: TOKEN, files: { "docs/README.md": "# Docs\n", "data/rules/jp.json": "{\"v\":1}\n", "netlify.toml": "[build]\n" } });
  t.after(() => gh.close());
  const base = { owner: "acme", repo: "qa-pwa", token: TOKEN, message: "Console: update JP rules\n\nApproved-by: QA lead", checkPath, apiBase: gh.url };
  return { gh, base };
}

test("happy path: one commit with update+create+delete, other files kept, fast-forward", async (t) => {
  const { gh, base } = await setup(t);
  const before = gh.state.main;
  const r = await commitToMain({ ...base, reviewedBaseSha: before, changes: [
    { path: "data/rules/jp.json", action: "update", content: "{\"v\":2}\n" },
    { path: "docs/changes/2026-12-12-jp.md", action: "create", content: "JP rules v2\n" },
    { path: "docs/README.md", action: "delete" },
  ] });
  assert.equal(r.previousSha, before);
  assert.equal(gh.state.main, r.commitSha);
  assert.deepEqual(gh.filesOnMain(), { "data/rules/jp.json": "{\"v\":2}\n", "docs/changes/2026-12-12-jp.md": "JP rules v2\n", "netlify.toml": "[build]\n" });
  const patch = gh.state.requests.find((q) => q.method === "PATCH");
  assert.equal(patch.body.force, false);
  const hdr = gh.state.requests[0].headers;
  assert.equal(hdr.accept, "application/vnd.github+json");
  assert.equal(hdr["x-github-api-version"], "2022-11-28");
  assert.ok(hdr["user-agent"]);
  assert.deepEqual(gh.state.requests.map((q) => q.method + " " + q.path.split("/git/")[1].split("/")[0]),
    ["GET ref", "GET commits", "POST trees", "POST commits", "PATCH refs"]);
});

test("main moved since review: refuse before writing anything", async (t) => {
  const { gh, base } = await setup(t);
  const reviewed = gh.state.main;
  gh.pushOther("docs/other.md", "x");
  await assert.rejects(commitToMain({ ...base, reviewedBaseSha: reviewed, changes: [{ path: "docs/a.md", action: "create", content: "a" }] }),
    (e) => e instanceof CommitError && e.code === "stale");
  assert.equal(gh.state.requests.filter((q) => q.method !== "GET").length, 0);
});

test("race: main moves between tree and ref update -> 422 -> conflict, main untouched", async (t) => {
  const { gh, base } = await setup(t);
  const reviewed = gh.state.main;
  gh.state.hooks.beforeRequest = (m, p) => { if (m === "POST" && p.endsWith("/git/commits")) gh.pushOther("docs/race.md", "r"); };
  await assert.rejects(commitToMain({ ...base, reviewedBaseSha: reviewed, changes: [{ path: "docs/a.md", action: "create", content: "a" }] }),
    (e) => e.code === "conflict" && /nothing was changed/.test(e.message));
  assert.equal(gh.filesOnMain()["docs/a.md"], undefined);
  assert.equal(gh.filesOnMain()["docs/race.md"], "r");
});

test("denied and malformed paths are rejected before any network call", async (t) => {
  const { gh, base } = await setup(t);
  for (const path of ["netlify.toml", ".github/workflows/x.yml", "public/sw.js", "src/../netlify.toml", "README.md", "src/app/package.json"]) {
    await assert.rejects(commitToMain({ ...base, reviewedBaseSha: gh.state.main, changes: [{ path, action: "create", content: "x" }] }),
      (e) => e.code === "path_denied", path);
  }
  assert.equal(gh.state.requests.length, 0);
});

test("action/content mismatch and bad SHA are invalid", async (t) => {
  const { gh, base } = await setup(t);
  await assert.rejects(commitToMain({ ...base, reviewedBaseSha: gh.state.main, changes: [{ path: "docs/a.md", action: "delete", content: "x" }] }), (e) => e.code === "invalid");
  await assert.rejects(commitToMain({ ...base, reviewedBaseSha: gh.state.main, changes: [{ path: "docs/a.md", action: "update" }] }), (e) => e.code === "invalid");
  await assert.rejects(commitToMain({ ...base, reviewedBaseSha: "main", changes: [{ path: "docs/a.md", action: "create", content: "" }] }), (e) => e.code === "invalid");
});

test("bad token -> auth error; the token never appears in any error", async (t) => {
  const { gh, base } = await setup(t);
  const err = await commitToMain({ ...base, token: "github_pat_WRONG_wrong_wrong", reviewedBaseSha: gh.state.main, changes: [{ path: "docs/a.md", action: "create", content: "a" }] }).catch((e) => e);
  assert.equal(err.code, "auth");
  assert.ok(!JSON.stringify({ ...err, m: err.message }).includes("github_pat_"));
});

test("rate limit (403 + x-ratelimit-remaining: 0) -> rate_limited with a wait time", async (t) => {
  const { gh, base } = await setup(t);
  gh.state.rateLimited = true;
  const err = await commitToMain({ ...base, reviewedBaseSha: "a".repeat(40), changes: [{ path: "docs/a.md", action: "create", content: "a" }] }).catch((e) => e);
  assert.equal(err.code, "rate_limited");
  assert.ok(err.retryAfterSec > 60 && err.retryAfterSec <= 120);
});

test("deleting a file that does not exist fails at the tree step and main is untouched", async (t) => {
  const { gh, base } = await setup(t);
  const before = gh.state.main;
  const err = await commitToMain({ ...base, reviewedBaseSha: before, changes: [{ path: "docs/missing.md", action: "delete" }] }).catch((e) => e);
  assert.equal(err.code, "upstream");
  assert.equal(gh.state.main, before);
});
