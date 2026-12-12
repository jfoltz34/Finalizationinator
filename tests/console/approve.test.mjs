// C1: POST /api/proposals/:id/approve against private A6 mocks (Supabase, GitHub) and a local Blobs server.
// docs/13 §4.9 steps 1-10, docs/07 SEC-APPR-01..10, ABUSE-22/23/24/25/26/27/29/30/41, R4 15a-c.
// Never calls the real GitHub: GITHUB_API_URL is this file's loopback mock; the token is the dummy test value.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { getStore } from "@netlify/blobs";
import { startConsoleWorld, buildAgents, ctx, post, expectStdHeaders, ADMIN_ID, ghPatches } from "./helpers.mjs";

let W, approveFn, tools, prp, allow;
const T = {};
const ACTOR = { userId: ADMIN_ID, role: "super_admin", aal: "aal2" };

beforeAll(async () => {
  buildAgents();
  W = await startConsoleWorld();
  approveFn = (await import("../../netlify/functions/proposal-approve.mts")).default;
  tools = await import("../../netlify/functions/_lib/tools.mts");
  prp = await import("../../netlify/functions/_lib/proposals.mts");
  allow = await import("../../netlify/functions/_lib/allowlist.mts");
});
afterAll(() => W.stop());
beforeEach(async () => {
  W.env();
  W.gh.reset();
  await W.clearRateLimits();
  W.setRole(ADMIN_ID, "super_admin");
  T.admin2 = W.tokens.admin2();
});
afterEach(() => vi.restoreAllMocks());

/** A real proposal through the propose_changes tool (paths, base files, diff, hash all server-made). */
async function propose(files, message = "Update the guide") {
  const out = await tools.runTool("propose_changes", { files, message, rationale: "Test rationale with a source." },
    { agent: "qa-engineer", actor: ACTOR, requestId: "req-propose", source: "chat", jobId: null, signal: AbortSignal.timeout(5000) });
  expect(out.ok, out.content).toBe(true);
  const loaded = await prp.loadProposal(out.proposal.proposalId);
  return loaded.p;
}

/** A record written straight to the store (for bad paths, old proposals and crashed leases). */
async function storeRaw(overrides = {}, changes = [{ path: "docs/new.md", content: "# New\n" }]) {
  const now = Date.now();
  const p = {
    id: prp.newProposalId(), agent: "qa-engineer", source: "chat", jobId: null, repo: "test-owner/test-repo", branch: "main",
    baseCommit: W.gh.state.main, message: "docs: raw", rationale: "raw",
    changes: changes.map((c) => ({ path: c.path, action: c.action ?? "create", mode: "100644", content: c.content, beforeSha: c.beforeSha ?? null, bytes: Buffer.byteLength(c.content) })),
    diff: changes.map((c) => ({ path: c.path, unified: "", added: 1, removed: 0, truncated: false })),
    redFlags: [], executable: false, contentHash: "", status: "pending", approvingUntil: null,
    createdAt: new Date(now).toISOString(), expiresAt: new Date(now + 86400000).toISOString(),
    createdBy: { userId: ADMIN_ID, role: "super_admin" }, approvedBy: null, rejectedBy: null, rejectReason: null,
    commitSha: null, staleAt: null, failure: null, ...overrides,
  };
  p.contentHash = overrides.contentHash ?? allow.contentHash(p.changes);
  await prp.saveNewProposal(p);
  return p;
}

/** The GitHub mock's blob ids are not git's ("blob <content>" hashed), so W6 (A) recovery could never match there.
 *  This spy rewrites `sha` in contents-API answers to the real git blob SHA-1 of the returned content. */
async function realBlobShas() {
  const { gitBlobSha } = await import("../../netlify/functions/_lib/github.mts");
  const prev = globalThis.fetch;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const res = await prev(url, init);
    if ((init?.method ?? "GET") !== "GET" || !String(url).includes("/contents/") || res.status !== 200) return res;
    const j = await res.json();
    if (j?.type === "file" && typeof j.content === "string") j.sha = gitBlobSha(Buffer.from(j.content.replace(/\n/g, ""), "base64").toString("utf8"));
    return new Response(JSON.stringify(j), { status: 200, headers: { "content-type": "application/json" } });
  });
}

const approve = (id, body, { token = T.admin2, ...opts } = {}) =>
  approveFn(post(`/api/proposals/${id}/approve`, body, { token, ...opts }), ctx({ id }));
const status = async (id) => (await prp.loadProposal(id)).p.status;
const auditTypes = async () => {
  const store = getStore({ name: "audit", consistency: "strong" });
  const { blobs } = await store.list({ prefix: "dev:audit/" });
  const out = [];
  for (const b of blobs) out.push(await store.get(b.key, { type: "json" }));
  return out;
};

describe("Approve: the happy path (one commit, force:false, server trailers)", () => {
  it("commits exactly once with the trailers and records committed", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "# Guide\n\nLine one.\nLine two, edited.\n" }]);
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(200);
    expectStdHeaders(expect, res);
    const body = await res.json();
    expect(body).toEqual({ proposalId: p.id, status: "committed", commitSha: expect.stringMatching(/^[0-9a-f]{40}$/), commitUrl: `https://github.com/test-owner/test-repo/commit/${body.commitSha}`, files: 1 });

    const commits = W.gh.commits();
    expect(commits).toHaveLength(1);
    expect(commits[0].sha).toBe(body.commitSha);
    expect(commits[0].modified).toEqual(["docs/guide.md"]);
    expect(commits[0].message).toBe(`Update the guide\n\nAgent: qa-engineer\nProposal: ${p.id}\nApproved-by: supabase-user ${ADMIN_ID}`);
    const patches = ghPatches(W.gh);
    expect(patches).toHaveLength(1);
    expect(patches[0].body).toEqual({ sha: body.commitSha, force: false });
    expect(W.gh.filesOnMain()["docs/guide.md"]).toBe("# Guide\n\nLine one.\nLine two, edited.\n");
    for (const r of W.gh.state.requests) expect(r.headers["user-agent"]).toBeTruthy();

    const stored = (await prp.loadProposal(p.id)).p;
    expect(stored).toMatchObject({ status: "committed", commitSha: body.commitSha, approvingUntil: null, approvedBy: { userId: ADMIN_ID, role: "super_admin", aal: "aal2" } });
    const types = (await auditTypes()).filter((e) => e.data?.proposalId === p.id).map((e) => e.type);
    expect(types).toEqual(expect.arrayContaining(["approve_attempt", "approve_committed"]));
  });

  it("a create on a new path commits as an added file", async () => {
    const p = await propose([{ path: "docs/new-page.md", content: "# New\n" }]);
    expect(p.changes[0]).toMatchObject({ action: "create", beforeSha: null });
    expect((await approve(p.id, { contentHash: p.contentHash })).status).toBe(200);
    expect(W.gh.commits()[0].added).toEqual(["docs/new-page.md"]);
  });

  it("replay after success → 409 not_pending, still one commit (ABUSE-23)", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "x\n" }]);
    expect((await approve(p.id, { contentHash: p.contentHash })).status).toBe(200);
    const again = await approve(p.id, { contentHash: p.contentHash });
    expect(again.status).toBe(409);
    expect((await again.json()).error).toBe("not_pending");
    expect(W.gh.commits()).toHaveLength(1);
  });
});

describe("ABUSE-41 / ABUSE-23: never two commits", () => {
  // The local BlobsServer does not make onlyIfMatch atomic under concurrency (the same [verify] as the rate limiter),
  // so a race may end with both requests refused and the proposal back to pending. What must ALWAYS hold is the
  // safety property: never two commits, never a 2xx without its commit, every refusal a clean 409.
  // Safety check shared by the race tests. Allowed outcomes on the local server: 200 (one commit, or a "recovered"
  // 200 naming the SAME commit, Q-6) and clean 409s. A lost conditional write can leave a live lease behind; the
  // test then lets it expire (what the 120 s TTL does in production) and approves again. Never two commits.
  async function raceIsSafe(p, rs) {
    for (const r of rs) expect([200, 409]).toContain(r.status);
    for (const r of rs.filter((x) => x.status === 409)) expect(["not_pending", "commit_busy", "stale"]).toContain((await r.clone().json()).error);
    const shas = new Set(await Promise.all(rs.filter((r) => r.status === 200).map(async (r) => (await r.json()).commitSha)));
    expect(shas.size).toBeLessThanOrEqual(1);
    const made = W.gh.commits().length;
    expect(made).toBeLessThanOrEqual(1);
    if (made === 0) {
      const rec = (await prp.loadProposal(p.id)).p;
      if (rec.status === "approving") {
        await getStore({ name: "proposals", consistency: "strong" }).setJSON(`dev:prp/${p.id}`, { ...rec, approvingUntil: new Date(Date.now() - 1000).toISOString() });
      }
      expect((await approve(p.id, { contentHash: p.contentHash })).status).toBe(200);
    }
    // Any later approve: 409, or at most a recovered 200 for the same commit. Never a new commit.
    const later = await approve(p.id, { contentHash: p.contentHash });
    expect([200, 409]).toContain(later.status);
    expect(W.gh.commits()).toHaveLength(1); // main moved exactly once (a racing PATCH, if any, was refused by force:false)
  }

  it("two parallel approves → exactly one commit in total; each refusal is a clean 409", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "parallel\n" }]);
    const rs = await Promise.all([approve(p.id, { contentHash: p.contentHash }), approve(p.id, { contentHash: p.contentHash })]);
    await raceIsSafe(p, rs);
  });

  it("five parallel approves, then a retry → exactly one commit in total", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "five\n" }]);
    const rs = await Promise.all(Array.from({ length: 5 }, () => approve(p.id, { contentHash: p.contentHash })));
    await raceIsSafe(p, rs);
  });

  it("interleaved: the second request loads after the first finished → 409 not_pending, one commit", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "seq\n" }]);
    const first = await approve(p.id, { contentHash: p.contentHash });
    const second = await approve(p.id, { contentHash: p.contentHash });
    expect([first.status, second.status]).toEqual([200, 409]);
    expect((await second.json()).error).toBe("not_pending");
    expect(W.gh.commits()).toHaveLength(1);
  });

  it("a second approve that loads while the first holds the lease → 409 not_pending", async () => {
    const p = await storeRaw({ status: "approving", approvingUntil: new Date(Date.now() + 60_000).toISOString() });
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("not_pending");
    expect(await status(p.id)).toBe("approving"); // untouched
    expect(W.gh.state.requests).toHaveLength(0);
  });

  it("W7: the in-process try-lock held → 409 not_pending, audited approve_denied with stage \"local\"; proposal and GitHub untouched", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "local\n" }]);
    const release = prp.tryLocalLock(`prp:${p.id}`);
    expect(release).toBeTypeOf("function");
    const ghBefore = W.gh.state.requests.length; // proposing read the base commit; the refused approve must add nothing
    const res = await approve(p.id, { contentHash: p.contentHash });
    release();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("not_pending");
    expect(await status(p.id)).toBe("pending");
    expect(W.gh.state.requests).toHaveLength(ghBefore);
    const denied = (await auditTypes()).find((e) => e.type === "approve_denied" && e.data.proposalId === p.id);
    expect(denied.data).toMatchObject({ stage: "local" });
    expect(denied.code ?? denied.data.code).toBe("not_pending");
  });

  it("a crashed approve whose lease expired can be approved again (main unchanged → commit)", async () => {
    const p = await storeRaw({ status: "approving", approvingUntil: new Date(Date.now() - 1000).toISOString() });
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(200);
    expect(W.gh.commits()).toHaveLength(1);
  });

  it("a crashed approve that had already moved main → re-approve is stale, never a second commit", async () => {
    const base = W.gh.state.main;
    const p = await storeRaw({ status: "approving", approvingUntil: new Date(Date.now() - 1000).toISOString(), baseCommit: base });
    W.gh.pushOther("docs/new.md", "# New\n"); // what the crashed run committed
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("stale");
    expect(await status(p.id)).toBe("stale");
    expect(ghPatches(W.gh)).toHaveLength(0);
  });
});

describe("integrity (SEC-APPR-07)", () => {
  it("wrong contentHash → 409 hash_mismatch, back to pending, no GitHub call", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "h\n" }]);
    const res = await approve(p.id, { contentHash: "sha256:" + "0".repeat(64) });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("hash_mismatch");
    expect(await status(p.id)).toBe("pending");
    expect(W.gh.state.requests.filter((r) => r.method !== "GET")).toHaveLength(0);
    const denied = (await auditTypes()).find((e) => e.type === "approve_denied" && e.data.proposalId === p.id);
    expect(denied.data.code).toBe("hash_mismatch");
  });

  it("stored content changed after review (hash recomputed from storage) → 409 hash_mismatch", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "reviewed\n" }]);
    const store = getStore({ name: "proposals", consistency: "strong" });
    const key = `dev:prp/${p.id}`;
    const rec = await store.get(key, { type: "json" });
    rec.changes[0].content = "swapped after review\n";
    await store.setJSON(key, rec);
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect((await res.json()).error).toBe("hash_mismatch");
    expect(W.gh.commits()).toHaveLength(0);
  });

  it.each([
    [{}, "no hash"],
    [{ contentHash: "a".repeat(64) }, "unprefixed 64-hex hash"],
    [{ contentHash: "sha256:" + "A".repeat(64) }, "uppercase hex"],
    [{ contentHash: "sha256:" + "0".repeat(64), extra: 1 }, "unknown field"],
    [{ contentHash: "sha256:" + "0".repeat(64), confirmRedFlags: "yes" }, "non-boolean confirmRedFlags"],
  ])("%s (%s) → 400 invalid_request", async (body) => {
    const p = await propose([{ path: "docs/guide.md", content: "b\n" }]);
    const res = await approve(p.id, body);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_request");
    expect(await status(p.id)).toBe("pending");
  });

  it.each([
    "netlify.toml", ".github/workflows/a.yml", ".GitHub/x", ".claude/x", "netlify/functions/_generated/agents.json",
    "supabase/migrations/x.sql", "public/sw.js", "public/_headers", "src/app/supabase.js", "src/pages/agents/x.js",
    "src/pwa/register.js", "tests/auth/x.test.ts", "auth/index.html", "index.html", "vite.config.js", ".env", "docs/../netlify.toml",
  ])("a stored proposal for %s → 422 invalid with path, no commit (ABUSE-22, approve side)", async (path) => {
    const p = await storeRaw({}, [{ path, content: "x\n" }]);
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBe("invalid");
    expect(body.path).toBe(path.slice(0, 80));
    expect(await status(p.id)).toBe("pending");
    expect(W.gh.commits()).toHaveLength(0);
  });

  it("red flags without confirmRedFlags → 428 confirm_required, back to pending; with it → 200 (ABUSE-26)", async () => {
    const p = await propose([{ path: "src/ui/hello.js", content: "export const hello = () => localStorage.getItem('x');\n" }]);
    expect(p.redFlags).toEqual(["token_access"]);
    expect(p.executable).toBe(true);
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(428);
    expect((await res.json()).error).toBe("confirm_required");
    expect(await status(p.id)).toBe("pending");
    const ok = await approve(p.id, { contentHash: p.contentHash, confirmRedFlags: true });
    expect(ok.status).toBe(200);
    expect(W.gh.commits()).toHaveLength(1);
  });

  it("a 25-hour-old proposal → 410 expired (ABUSE-25)", async () => {
    const old = new Date(Date.now() - 25 * 3600_000).toISOString();
    const p = await storeRaw({ createdAt: old });
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(410);
    expect((await res.json()).error).toBe("expired");
  });

  it("unknown or malformed proposal id → 404 proposal_not_found", async () => {
    expect((await (await approve("prp_01JF0000000000000000000000", { contentHash: "sha256:" + "0".repeat(64) })).json()).error).toBe("proposal_not_found");
    expect((await (await approve("prp_bad", { contentHash: "sha256:" + "0".repeat(64) })).json()).error).toBe("proposal_not_found");
  });
});

describe("stale base (SEC-APPR-09, ABUSE-24, R4 15a)", () => {
  it("main changed a touched file → 409 stale, status stale, no commit", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "mine\n" }]);
    W.gh.pushOther("docs/guide.md", "theirs\n");
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("stale");
    const stored = (await prp.loadProposal(p.id)).p;
    expect(stored.status).toBe("stale");
    expect(stored.staleAt).toBeTruthy();
    expect(ghPatches(W.gh)).toHaveLength(0);
  });

  it("a create path that now exists → stale", async () => {
    const p = await propose([{ path: "docs/brand-new.md", content: "mine\n" }]);
    W.gh.pushOther("docs/brand-new.md", "theirs\n");
    expect((await (await approve(p.id, { contentHash: p.contentHash })).json()).error).toBe("stale");
  });

  it("main moved but no touched file changed → commit on the new HEAD, the other change kept", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "mine\n" }]);
    W.gh.pushOther("docs/other.md", "unrelated\n");
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(200);
    const files = W.gh.filesOnMain();
    expect(files["docs/guide.md"]).toBe("mine\n");
    expect(files["docs/other.md"]).toBe("unrelated\n");
    expect(W.gh.commits().map((c) => c.message.split("\n")[0])).toEqual(["other", "Update the guide"]);
  });
});

describe("approve-level auth (SEC-APPR-02..04)", () => {
  it("a demoted admin (role changed in profiles) → 403 forbidden_role, nothing consumed", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "d\n" }]);
    const before = W.gh.state.requests.length;
    W.setRole(ADMIN_ID, "user");
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("forbidden_role");
    expect(await status(p.id)).toBe("pending");
    expect(W.gh.state.requests).toHaveLength(before);
  });

  it("aal1 → 403 mfa_required, even with REQUIRE_AAL2=false (strictAal)", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "a\n" }]);
    W.env({ REQUIRE_AAL2: "false" });
    const res = await approve(p.id, { contentHash: p.contentHash }, { token: W.tokens.admin1() });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("mfa_required");
  });

  it("a plain user → 403 forbidden_role", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "u\n" }]);
    expect((await (await approve(p.id, { contentHash: p.contentHash }, { token: W.tokens.user() })).json()).error).toBe("forbidden_role");
  });

  it.each([["staleStepUp", "totp older than 600 s"], ["noTotp", "no totp amr entry"]])("%s (%s) → 403 step_up_required (ABUSE-27)", async (kind) => {
    const p = await propose([{ path: "docs/guide.md", content: "s\n" }]);
    const res = await approve(p.id, { contentHash: p.contentHash }, { token: W.tokens[kind]() });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("step_up_required");
    expect(await status(p.id)).toBe("pending");
  });

  it("no token → 401; wrong Origin → 403 forbidden_origin; text/plain → 415", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "o\n" }]);
    expect((await approve(p.id, { contentHash: p.contentHash }, { token: null })).status).toBe(401);
    expect((await (await approve(p.id, { contentHash: p.contentHash }, { origin: "https://evil.example" })).json()).error).toBe("forbidden_origin");
    expect((await approve(p.id, { contentHash: p.contentHash }, { headers: { "content-type": "text/plain" } })).status).toBe(415);
    expect((await approveFn(new Request(`http://localhost:8888/api/proposals/${p.id}/approve`), ctx({ id: p.id }))).status).toBe(405);
  });
});

describe("context gate (SEC-CTX-02, ABUSE-29/30)", () => {
  it("deploy-preview without ALLOW_TEST_APPROVE → 403 approve_disabled_in_context", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "c\n" }]);
    W.env({ CONTEXT: "deploy-preview", ALLOW_TEST_APPROVE: "" });
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("approve_disabled_in_context");
  });

  it("ALLOW_TEST_APPROVE=1 with a non-loopback GITHUB_API_URL → 403, no request leaves", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "c\n" }]);
    W.env({ CONTEXT: "deploy-preview", GITHUB_API_URL: "https://evil.example" });
    const spy = vi.spyOn(globalThis, "fetch");
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("approve_disabled_in_context");
    expect(spy.mock.calls.some(([u]) => String(u).includes("evil.example"))).toBe(false);
  });

  it("ALLOW_TEST_APPROVE=1 without GITHUB_API_URL → 403", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "c\n" }]);
    W.env({ GITHUB_API_URL: "" });
    expect((await (await approve(p.id, { contentHash: p.contentHash })).json()).error).toBe("approve_disabled_in_context");
  });

  it("11th approve in an hour → 429 rate_limited with Retry-After", async () => {
    const rl = await import("../../netlify/functions/_lib/ratelimit.mts");
    const { start } = rl.windowOf("approve");
    await getStore({ name: "ratelimit", consistency: "strong" }).setJSON(`dev:rl:approve:${ADMIN_ID}:${start}`, { count: 10 });
    const p = await propose([{ path: "docs/guide.md", content: "r\n" }]);
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toMatch(/^\d+$/);
    await getStore({ name: "ratelimit", consistency: "strong" }).delete(`dev:rl:approve:${ADMIN_ID}:${start}`);
  });
});

describe("GitHub failures (SEC-GH-03, R4 15b/15c)", () => {
  it("GitHub 401 → 502 github_auth_failed (UI: token expired), back to pending, no commit", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "g\n" }]);
    W.env({ GITHUB_TOKEN: "test-github-token-expired" });
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(502);
    expectStdHeaders(expect, res);
    const body = await res.json();
    expect(body).toEqual({ error: "github_auth_failed", requestId: expect.any(String) });
    expect(JSON.stringify(body)).not.toMatch(/Bad credentials/);
    expect(await status(p.id)).toBe("pending");
    expect(W.gh.commits()).toHaveLength(0);
  });

  it("GitHub rate limit → 502 upstream_error with Retry-After, back to pending", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "g\n" }]);
    W.gh.state.rateLimited = true;
    const res = await approve(p.id, { contentHash: p.contentHash });
    W.gh.state.rateLimited = false;
    expect(res.status).toBe(502);
    expect(res.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(await status(p.id)).toBe("pending");
  });

  /** Wraps fetch so the ref PATCH behaves as `mode` says; everything else goes to the mock. */
  function patchFetch(mode) {
    const real = globalThis.fetch;
    return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (init?.method === "PATCH" && String(url).includes("/git/refs/heads/main")) {
        if (mode === "422") return new Response(JSON.stringify({ message: "Update is not a fast forward" }), { status: 422, headers: { "content-type": "application/json" } });
        if (mode === "landed-then-network-error") { await real(url, init); throw new TypeError("fetch failed"); }
        if (mode === "network-error") throw new TypeError("fetch failed");
      }
      return real(url, init);
    });
  }

  it("PATCH 422 while main did not move → 502 upstream_error, no retry, back to pending", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "422\n" }]);
    const spy = patchFetch("422");
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("upstream_error");
    expect(spy.mock.calls.filter(([, i]) => i?.method === "PATCH")).toHaveLength(1);
    expect(await status(p.id)).toBe("pending");
    expect(W.gh.commits()).toHaveLength(0);
  });

  it("PATCH that landed but whose response was lost → re-read main, committed (recovered), one PATCH", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "lost response\n" }]);
    const spy = patchFetch("landed-then-network-error");
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(200);
    expect(spy.mock.calls.filter(([, i]) => i?.method === "PATCH")).toHaveLength(1);
    expect(W.gh.commits()).toHaveLength(1);
    const committed = (await auditTypes()).find((e) => e.type === "approve_committed" && e.data.proposalId === p.id);
    expect(committed.data.recovered).toBe(true);
  });

  it("PATCH network error that did not land → 502, status failed, never re-sent", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "net\n" }]);
    const spy = patchFetch("network-error");
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(502);
    expect(spy.mock.calls.filter(([, i]) => i?.method === "PATCH")).toHaveLength(1);
    const stored = (await prp.loadProposal(p.id)).p;
    expect(stored.status).toBe("failed");
    expect(stored.failure).toBe("upstream_error");
    expect(W.gh.commits()).toHaveLength(0);
  });

  it("approve_attempt audit write fails → 503 audit_unavailable, no GitHub write, back to pending (SEC-AUD-03)", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "audit\n" }]);
    const real = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const body = typeof init?.body === "string" ? init.body : init?.body instanceof Uint8Array ? Buffer.from(init.body).toString() : "";
      if (String(init?.method).toUpperCase() === "PUT" && body.includes('"type":"approve_attempt"')) return new Response("boom", { status: 500 });
      return real(url, init);
    });
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("audit_unavailable");
    expect(await status(p.id)).toBe("pending");
    expect(W.gh.state.requests.filter((r) => r.method !== "GET")).toHaveLength(0);
  });

  it("commit lock held by another approve → 409 commit_busy, back to pending", async () => {
    const p = await propose([{ path: "docs/guide.md", content: "lock\n" }]);
    const owner = await prp.acquireCommitLock();
    const res = await approve(p.id, { contentHash: p.contentHash });
    await prp.releaseCommitLock(owner);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("commit_busy");
    expect(await status(p.id)).toBe("pending");
  });
});

describe("W5 fixes: diff_truncated (D27), message rule (D24/Q-4), deadline-bounded re-read and trailer recovery (Q-6)", () => {
  const sameAudit = async (id) => (await auditTypes()).filter((e) => e.data?.proposalId === id).map((e) => e.type);

  it("a truncated diff → 422 diff_truncated before the lease: status untouched, no approve_attempt, no GitHub call", async () => {
    const p = await storeRaw();
    const rec = (await prp.loadProposal(p.id)).p;
    rec.diff[0].truncated = true;
    await getStore({ name: "proposals", consistency: "strong" }).setJSON(`dev:prp/${p.id}`, rec);
    const before = W.gh.state.requests.length;
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(422);
    expectStdHeaders(expect, res);
    expect((await res.json()).error).toBe("diff_truncated");
    const stored = (await prp.loadProposal(p.id)).p;
    expect(stored.status).toBe("pending");
    expect(stored.approvingUntil).toBeNull();
    expect(W.gh.state.requests.length).toBe(before);
    const types = await sameAudit(p.id);
    expect(types).not.toContain("approve_attempt");
    expect(types).toContain("approve_denied");
  });

  it("the stored `truncated` flag, or a change with no diff entry, also blocks (fail closed)", async () => {
    const a = await storeRaw({ truncated: true });
    expect((await approve(a.id, { contentHash: a.contentHash })).status).toBe(422);
    const b = await storeRaw({ diff: [] });
    const res = await approve(b.id, { contentHash: b.contentHash });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe("diff_truncated");
    expect(W.gh.commits()).toHaveLength(0);
  });

  it("a diff over 200 KB is flagged at propose time and refused at approve", async () => {
    const big = Array.from({ length: 30000 }, (_, i) => `line ${i} ${"x".repeat(4)}`).join("\n") + "\n"; // ~ 400 KB of diff text
    const out = await tools.runTool("propose_changes", { files: [{ path: "docs/big.md", content: big.slice(0, 200_000) }], message: "Add a big page", rationale: "r" },
      { agent: "qa-engineer", actor: ACTOR, requestId: "req-big", source: "chat", jobId: null, signal: AbortSignal.timeout(5000) });
    expect(out.ok).toBe(true);
    const parsed = JSON.parse(out.content);
    const p = (await prp.loadProposal(out.proposal.proposalId)).p;
    expect(p.diff[0].truncated).toBe(true); // 200 000 bytes of content + one "+" per line > the 200 KB diff cap
    expect(parsed.truncated).toBe(true);
    expect(p.truncated).toBe(true);
    const view = await (await import("../../netlify/functions/proposal-get.mts")).proposalView(p);
    expect(view.truncated).toBe(true);
    expect((await approve(p.id, { contentHash: p.contentHash })).status).toBe(422);
  });

  it.each(["docs: x", "rules(jp): x", "Fix: typo in guide", "feat!: x"])("message %j is accepted (D24)", (message) => {
    expect(allow.checkMessage(message)).toBe(true);
    expect(tools.validateProposeInput({ files: [{ path: "docs/a.md", content: "a" }], message, rationale: "r" }).ok).toBe(true);
  });
  it.each(["Approved-by: x", " reviewed-by: x", "Agent: qa", "PROPOSAL : prp_x", "signed-off-by:x", "Co-Authored-By: a", "a\nb", "   ", ""])("message %j is refused (D24)", (message) => {
    expect(allow.checkMessage(message)).toBe(false);
    expect(tools.validateProposeInput({ files: [{ path: "docs/a.md", content: "a" }], message, rationale: "r" })).toEqual({ ok: false, errors: ["invalid_message"] });
  });

  it("a stored record whose message breaks the rule → 422 invalid at approve, back to pending, no commit (Q-4)", async () => {
    const p = await storeRaw({ message: "Approved-by: someone-else" });
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe("invalid");
    expect(await status(p.id)).toBe("pending");
    expect(W.gh.commits()).toHaveLength(0);
  });

  it("PATCH lands but the answer comes too late to re-read within the deadline → failed, no re-read; a later re-approve finds the trailer → committed (recovered), no second PATCH", async () => {
    W.env({ FUNCTION_TIME_LIMIT_MS: "2000" });
    const p = await propose([{ path: "docs/guide.md", content: "late\n" }]);
    const real = globalThis.fetch;
    let heads = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const u = String(url);
      if (init?.method === "PATCH" && u.includes("/git/refs/heads/main")) {
        await real(url, { ...init, signal: undefined });
        await new Promise((r) => setTimeout(r, 1450)); // past FUNCTION_TIME_LIMIT_MS − 500 ms − 200 ms
        throw new TypeError("fetch failed");
      }
      if ((!init?.method || init.method === "GET") && u.includes("/git/ref/heads/main")) heads++;
      return real(url, init);
    });
    const headsBefore = () => heads;
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect([502, 504]).toContain(res.status); // the deadline signal fired during the PATCH → upstream_timeout
    const afterFirst = headsBefore();
    expect(afterFirst).toBe(1); // the HEAD read before the commit only; no post-timeout re-read
    expect((await prp.loadProposal(p.id)).p.status).toBe("failed");
    const sha = W.gh.state.main;
    vi.restoreAllMocks();

    // The owner retries: simulate the proposal being handed back with an expired lease (the crashed-run shape).
    const rec = (await prp.loadProposal(p.id)).p;
    await getStore({ name: "proposals", consistency: "strong" }).setJSON(`dev:prp/${p.id}`, { ...rec, status: "approving", approvingUntil: new Date(Date.now() - 1000).toISOString(), failure: null });
    W.env();
    await realBlobShas();
    const patchesBefore = ghPatches(W.gh).length;
    const again = await approve(p.id, { contentHash: p.contentHash });
    expect(again.status).toBe(200);
    expect((await again.json()).commitSha).toBe(sha);
    expect(W.gh.commits()).toHaveLength(1); // the one from the first attempt
    expect(ghPatches(W.gh).length).toBe(patchesBefore); // no second PATCH
    expect(await status(p.id)).toBe("committed");
    const committed = (await auditTypes()).find((e) => e.type === "approve_committed" && e.data.proposalId === p.id);
    expect(committed.data.recovered).toBe(true);
  }, 15_000);

  it("W6 (A): HEAD carries our trailer but different content for a changed path → not recovered; the stale rule decides", async () => {
    const p = await storeRaw({ status: "approving", approvingUntil: new Date(Date.now() - 1000).toISOString() }, [{ path: "docs/new.md", content: "# New\n" }]);
    W.gh.pushOther("docs/new.md", "# Something else\n");
    await realBlobShas(); // real ids, so only the content difference can stop recovery
    W.gh.state.commits.get(W.gh.state.main).message = `Forged\n\nAgent: qa-engineer\nProposal: ${p.id}\nApproved-by: supabase-user ${ADMIN_ID}`;
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("stale");
    expect(await status(p.id)).toBe("stale");
    expect(ghPatches(W.gh)).toHaveLength(0);
    expect((await auditTypes()).some((e) => e.type === "approve_committed" && e.data.proposalId === p.id)).toBe(false);
  });

  it("W6 (A): HEAD carries our trailer AND our exact content → committed (recovered), no new commit", async () => {
    const p = await storeRaw({ status: "approving", approvingUntil: new Date(Date.now() - 1000).toISOString() }, [{ path: "docs/new.md", content: "# New\n" }]);
    W.gh.pushOther("docs/new.md", "# New\n");
    const sha = W.gh.state.main;
    W.gh.state.commits.get(sha).message = `Add page\n\nAgent: qa-engineer\nProposal: ${p.id}\nApproved-by: supabase-user ${ADMIN_ID}`;
    await realBlobShas();
    const res = await approve(p.id, { contentHash: p.contentHash });
    expect(res.status).toBe(200);
    expect((await res.json()).commitSha).toBe(sha);
    expect(ghPatches(W.gh)).toHaveLength(0);
    expect(W.gh.state.main).toBe(sha);
  });

  it("gitBlobSha matches git's own blob ids", async () => {
    const gh = await import("../../netlify/functions/_lib/github.mts");
    expect(gh.gitBlobSha("hello\n")).toBe("ce013625030ba8dba906f756967f9e9ca394464a"); // git hash-object of "hello\n"
    expect(gh.gitBlobSha("")).toBe("e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
    expect(gh.gitBlobSha("é\n")).toBe((await import("node:crypto")).createHash("sha1").update(Buffer.concat([Buffer.from("blob 3\0"), Buffer.from("é\n")])).digest("hex"));
  });

  it("hasProposalTrailer matches only the exact server trailer line", async () => {
    const gh = await import("../../netlify/functions/_lib/github.mts");
    expect(gh.hasProposalTrailer("Update\n\nAgent: a\nProposal: prp_1\nApproved-by: supabase-user u", "prp_1")).toBe(true);
    expect(gh.hasProposalTrailer("Proposal: prp_1", "prp_1")).toBe(false);
    expect(gh.hasProposalTrailer("Update\n\nProposal: prp_12", "prp_1")).toBe(false);
    expect(gh.hasProposalTrailer("Update\n\nX\n\nother", "prp_1")).toBe(false);
    expect(gh.hasProposalTrailer(null, "prp_1")).toBe(false);
  });
});
