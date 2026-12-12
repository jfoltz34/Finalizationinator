// Browser-reachable API authorisation: /api/me, health, headers, origin checks (ABUSE-01..10, 19, 20, 39, 40).
// Minted tokens come from the Supabase mock (tests/setup/mint.mjs). Runs against the real Functions on the runner.
import { test, expect } from "@playwright/test";
import { SB, ORIGIN, mintToken, authHeaders, postHeaders, getJson, postJson, resetMocks, USER_ID, ADMIN_ID } from "./helpers.mjs";

// API-level checks do not depend on the device, and every rejected token counts toward the per-IP authfail limit
// (30 / 10 min, SEC-RL-01). Running them once, on the desktop project, keeps a full three-project run under that budget.
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop-chromium", "API checks run once, on the desktop project (authfail budget)");
  await resetMocks();
});

const BAD_KINDS = ["expired", "wrong-iss", "wrong-aud", "none", "hs256", "tampered", "unknown-kid", "jku"];

for (const kind of BAD_KINDS) {
  test(`/api/me rejects a ${kind} token with 401 and a flat error body`, async ({ request }) => {
    const r = await request.get("/api/me", { headers: authHeaders(await mintToken({ kind, user: "user" })) });
    expect(r.status()).toBe(401);
    expect(Object.keys(await r.json()).sort()).toEqual(["error", "requestId"]);
  });
}

test("ABUSE-05: a jku header never makes the server fetch an attacker URL", async ({ request }) => {
  await request.get("/api/me", { headers: authHeaders(await mintToken({ kind: "jku", user: "admin", aal: "aal2" })) });
  expect((await getJson(`${SB}/__test/attacker-fetches`)).count).toBe(0);
});

test("ABUSE-04: HS256 token naming a planted oct key is rejected", async ({ request }) => {
  await postJson(`${SB}/__test/jwks-mode`, { mode: "oct" });
  const r = await request.get("/api/me", { headers: authHeaders(await mintToken({ kind: "hs256-oct", user: "admin", aal: "aal2" })) });
  expect(r.status()).toBe(401);
});

test("ABUSE-09: no header, publishable key as bearer, ?access_token= and an oversize token are 401", async ({ request }) => {
  expect((await request.get("/api/me")).status()).toBe(401);
  expect((await request.get("/api/me", { headers: authHeaders("sb_publishable_TEST_ONLY") })).status()).toBe(401);
  const t = await mintToken({ user: "user" });
  expect((await request.get(`/api/me?access_token=${t}`)).status()).toBe(401);
  expect((await request.get("/api/me", { headers: authHeaders("a".repeat(4097)) })).status()).toBe(401);
});

test("/api/me: user, admin at aal1 and admin at aal2 all get 200 with exactly the documented body", async ({ request }) => {
  const cases = [
    [{ user: "user" }, { userId: USER_ID, role: "user", aal: "aal1", mfaRequired: false }],
    [{ user: "admin" }, { userId: ADMIN_ID, role: "super_admin", aal: "aal1", mfaRequired: true }],
    [{ user: "admin", aal: "aal2" }, { userId: ADMIN_ID, role: "super_admin", aal: "aal2", mfaRequired: false }],
  ];
  for (const [opts, want] of cases) {
    const r = await request.get("/api/me", { headers: authHeaders(await mintToken(opts)) });
    expect(r.status()).toBe(200);
    expect(await r.json()).toEqual(want);
  }
});

test("ABUSE-10: role comes from the profiles row, not from token metadata or a later demotion (ABUSE-13)", async ({ request }) => {
  // user token: whatever its metadata, the row says user
  const u = await request.get("/api/me", { headers: authHeaders(await mintToken({ user: "user" })) });
  expect((await u.json()).role).toBe("user");
  const t = await mintToken({ user: "admin", aal: "aal2" });
  expect((await (await request.get("/api/me", { headers: authHeaders(t) })).json()).role).toBe("super_admin");
  await postJson(`${SB}/__test/set-role`, { id: ADMIN_ID, role: "user" });
  expect((await (await request.get("/api/me", { headers: authHeaders(t) })).json()).role).toBe("user"); // same token, fresh read
});

test("ABUSE-15: profile read 500 or 401 is 503 auth_unavailable; 0 or 2 rows is 403 forbidden_role", async ({ request }) => {
  const t = await mintToken({ user: "user" });
  await postJson(`${SB}/__test/force`, { prefix: "/rest/v1/profiles", status: 500, body: { message: "boom" }, times: 1 });
  expect((await request.get("/api/me", { headers: authHeaders(t) })).status()).toBe(503);
  await postJson(`${SB}/__test/force`, { prefix: "/rest/v1/profiles", status: 401, body: { code: "PGRST301", message: "JWT invalid" }, times: 1 });
  const unauth = await request.get("/api/me", { headers: authHeaders(t) });
  expect(unauth.status()).toBe(503);
  expect((await unauth.json()).error).toBe("auth_unavailable");
  const row = (id) => ({ id, role: "super_admin", created_at: "2026-01-01T00:00:00Z" });
  for (const body of [[], [row(USER_ID), row(ADMIN_ID)]]) { // 0 rows, 2 rows
    await postJson(`${SB}/__test/force`, { prefix: "/rest/v1/profiles", status: 200, body, times: 1 });
    const r = await request.get("/api/me", { headers: authHeaders(t) });
    expect(r.status(), JSON.stringify(body).slice(0, 20)).toBe(403);
    expect((await r.json()).error).toBe("forbidden_role");
  }
});

test("ABUSE-20/39: API responses are no-store, nosniff, carry X-Request-Id and have no CORS headers, also on errors", async ({ request }) => {
  for (const [path, headers] of [["/api/health", {}], ["/api/me", {}], ["/api/me", authHeaders(await mintToken({ user: "user" }))], ["/api/nope", authHeaders(await mintToken({ user: "user" }))]]) {
    const r = await request.get(path, { headers });
    const h = r.headers();
    expect(h["cache-control"], path).toMatch(/no-store/);
    expect(h["x-content-type-options"], path).toBe("nosniff");
    expect(h["x-request-id"], `${path} X-Request-Id (docs/13 §2.1 as amended: every /api/* response incl. health)`).toBeTruthy();
    expect(Object.keys(h).filter((k) => k.startsWith("access-control-")), path).toEqual([]);
  }
});

test("ABUSE-40: /api/health is public and says nothing about config", async ({ request }) => {
  const r = await request.get("/api/health");
  expect(r.status()).toBe(200);
  const body = await r.json();
  expect(body.ok).toBe(true);
  expect(JSON.stringify(body)).not.toMatch(/supabase|token|key|secret|127\.0\.0\.1/i);
  expect((await request.post("/api/health", { headers: { Origin: ORIGIN, "Content-Type": "application/json" }, data: {} })).status()).toBe(405);
});


// FIXME: the runner caches the JWKS (<= 10 min) after the first request, so the mock's jwks-mode "error" never reaches the getUser path in a long-lived runner.
// Cover the mapping as a function test in tests/auth (mock fetch, cold JWKS cache); keep this spec for a runner started with JWKS down.
test.fixme("getUser fallback: 403 session_not_found maps to 401, 429 maps to 503 auth_unavailable (jwks unavailable -> auto uses getUser)", async ({ request }) => {
  await postJson(`${SB}/__test/jwks-mode`, { mode: "error" });
  const t = await mintToken({ user: "user" });
  await postJson(`${SB}/__test/force`, { prefix: "/auth/v1/user", status: 403, body: { code: 403, error_code: "session_not_found", msg: "Session from session_id claim in JWT does not exist" }, times: 1 });
  const gone = await request.get("/api/me", { headers: authHeaders(t) });
  expect(gone.status()).toBe(401);
  expect((await gone.json()).error).toBe("unauthorized");
  await postJson(`${SB}/__test/force`, { prefix: "/auth/v1/user", status: 429, body: { code: 429, error_code: "over_request_rate_limit", msg: "rate" }, times: 1 });
  const limited = await request.get("/api/me", { headers: authHeaders(t) });
  expect(limited.status()).toBe(503);
  expect((await limited.json()).error).toBe("auth_unavailable");
  // and with the JWKS back and the session live, the same token works again
  await postJson(`${SB}/__test/jwks-mode`, { mode: "error" });
  expect((await request.get("/api/me", { headers: authHeaders(t) })).status()).toBe(200);
});

test("a signed-out session: the token still verifies by signature in jwks mode but getUser says 403 session_not_found (mock realism)", async () => {
  const t = await mintToken({ user: "user" });
  const ok = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: "x", authorization: `Bearer ${t}` } });
  expect(ok.status).toBe(200);
  await fetch(`${SB}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey: "x", authorization: `Bearer ${t}` } });
  const gone = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: "x", authorization: `Bearer ${t}` } });
  expect(gone.status).toBe(403);
  expect((await gone.json()).error_code).toBe("session_not_found");
});
