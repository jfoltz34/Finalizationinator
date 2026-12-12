// Browser-reachable API authorisation: /api/me, health, headers, origin checks (ABUSE-01..10, 19, 20, 39, 40).
// Minted tokens come from the Supabase mock (tests/setup/mint.mjs). Runs against the real Functions on the runner.
import { test, expect } from "@playwright/test";
import { SB, ORIGIN, mintToken, authHeaders, postHeaders, getJson, postJson, resetMocks, USER_ID, ADMIN_ID } from "./helpers.mjs";

test.beforeEach(async () => { await resetMocks(); });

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

test("ABUSE-15: profile row missing or the profile read failing fails closed", async ({ request }) => {
  const t = await mintToken({ user: "user" });
  await postJson(`${SB}/__test/force`, { prefix: "/rest/v1/profiles", status: 500, body: { message: "boom" }, times: 1 });
  expect((await request.get("/api/me", { headers: authHeaders(t) })).status()).toBe(503);
  await postJson(`${SB}/__test/force`, { prefix: "/rest/v1/profiles", status: 200, body: [], times: 1 });
  expect((await request.get("/api/me", { headers: authHeaders(t) })).status()).toBe(403);
});

test("ABUSE-20/39: API responses are no-store, nosniff, carry X-Request-Id and have no CORS headers, also on errors", async ({ request }) => {
  for (const [path, headers] of [["/api/health", {}], ["/api/me", {}], ["/api/me", authHeaders(await mintToken({ user: "user" }))], ["/api/nope", authHeaders(await mintToken({ user: "user" }))]]) {
    const r = await request.get(path, { headers });
    const h = r.headers();
    expect(h["cache-control"], path).toMatch(/no-store/);
    expect(h["x-content-type-options"], path).toBe("nosniff");
    expect(h["x-request-id"], path).toBeTruthy();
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

test("ABUSE-19: a POST with a foreign, missing or null Origin, cross-site fetch metadata or wrong content type is refused", async ({ request }) => {
  const t = await mintToken({ user: "admin", aal: "aal2" });
  const url = "/api/proposals/prp_00000000000000000000000000/reject";
  const attempts = [
    ["foreign origin", { Origin: "https://evil.example" }, 403],
    ["null origin", { Origin: "null" }, 403],
    ["cross-site", { "Sec-Fetch-Site": "cross-site" }, 403],
    ["text/plain", { "Content-Type": "text/plain" }, 415],
    ["form", { "Content-Type": "application/x-www-form-urlencoded" }, 415],
  ];
  for (const [label, extra, status] of attempts) {
    const r = await request.post(url, { headers: postHeaders(t, extra), data: "{}" });
    expect(r.status(), label).toBe(status);
  }
  const noOrigin = { ...postHeaders(t) }; delete noOrigin.Origin;
  expect((await request.post(url, { headers: noOrigin, data: "{}" })).status(), "no origin").toBe(403);
});
