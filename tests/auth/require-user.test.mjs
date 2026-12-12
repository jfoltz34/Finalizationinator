// requireUser against the A6 Supabase mock: docs/13 §5, docs/07 SEC-AUTH-01..05, ABUSE-01..09.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";
import { requireUser } from "../../netlify/functions/_lib/auth.mts";
import { createKeys, signJwt, buildClaims } from "../mocks/tokens.mjs";
import { TEST_USERS, countingServer, expectHttpError, req, requestsTo, signCustom, signWithHeader, startMock, useMockEnv } from "./helpers.mjs";

let mock;
beforeAll(async () => { mock = await startMock(); });
afterAll(async () => { await mock.close(); });
beforeEach(() => useMockEnv(mock));

const noNetwork = () => expect(mock.state.requests).toHaveLength(0);

describe("valid tokens", () => {
  it("accepts an ES256 admin aal2 token and returns sub, aal, amr, email, token", async () => {
    const token = mock.mint({ user: "admin", aal: "aal2" });
    const u = await requireUser(req(token));
    expect(u.userId).toBe(TEST_USERS.admin.id);
    expect(u.aal).toBe("aal2");
    expect(u.email).toBe(TEST_USERS.admin.email);
    expect(u.amr.some((e) => e.method === "totp")).toBe(true);
    expect(u.token).toBe(token);
    expect(requestsTo(mock, "/auth/v1/.well-known/jwks.json")).toHaveLength(1);
    expect(requestsTo(mock, "/auth/v1/user")).toHaveLength(0); // JWKS mode does not round-trip
  });

  it("a user aal1 token gives aal1; a missing aal claim is aal1; missing amr is []", async () => {
    expect((await requireUser(req(mock.mint({ user: "user" })))).aal).toBe("aal1");
    const t = signCustom(mock, { aal: undefined, amr: undefined }, { user: "admin" });
    const u = await requireUser(req(t));
    expect(u.aal).toBe("aal1");
    expect(u.amr).toEqual([]);
  });

  it("caches the JWKS across requests (one fetch for several tokens)", async () => {
    for (let i = 0; i < 3; i++) await requireUser(req(mock.mint({ user: "user" })));
    expect(requestsTo(mock, "/auth/v1/.well-known/jwks.json")).toHaveLength(1);
  });
});

describe("401 before any network call (SEC-AUTH-01)", () => {
  it.each([
    ["missing header", null],
    ["publishable key as Bearer", "sb_publishable_TEST_ONLY"],
    ["two parts", "aaa.bbb"],
    ["garbage", "not a jwt"],
  ])("%s -> 401 unauthorized", async (_n, token) => {
    await expectHttpError(requireUser(req(token)), 401, "unauthorized");
    noNetwork();
  });

  it("non-Bearer schemes and a token only in ?access_token= are refused", async () => {
    const t = mock.mint({ user: "user" });
    await expectHttpError(requireUser(req(null, { headers: { authorization: `Basic ${t}` } })), 401, "unauthorized");
    await expectHttpError(requireUser(req(null, { headers: { authorization: `bearer ${t}` } })), 401, "unauthorized");
    await expectHttpError(requireUser(req(null, { url: `http://localhost:8888/api/me?access_token=${t}` })), 401, "unauthorized");
    noNetwork();
  });

  it("ABUSE-02 alg none (empty signature) -> 401, no network", async () => {
    await expectHttpError(requireUser(req(mock.mint({ kind: "none", user: "admin", aal: "aal2" }))), 401, "unauthorized");
    noNetwork();
  });

  it("ABUSE-03 alg HS256 (alg confusion) -> 401, no network", async () => {
    await expectHttpError(requireUser(req(mock.mint({ kind: "hs256", user: "admin", aal: "aal2" }))), 401, "unauthorized");
    const withPub = signJwt(buildClaims({ issuer: mock.issuer, user: "admin", aal: "aal2" }), { alg: "HS256", secret: "sb_publishable_TEST_ONLY", kid: mock.keys.kid });
    await expectHttpError(requireUser(req(withPub)), 401, "unauthorized");
    noNetwork();
  });

  it("ABUSE-09 a 9 KB token -> 401, no network", async () => {
    const t = signCustom(mock, { pad: "x".repeat(9000) });
    expect(t.length).toBeGreaterThan(8192);
    await expectHttpError(requireUser(req(t)), 401, "unauthorized");
    noNetwork();
  });

  it("typ other than JWT -> 401", async () => {
    const t = signCustom(mock, {}, { header: { typ: "at+jwt" } });
    await expectHttpError(requireUser(req(t)), 401, "unauthorized");
    noNetwork();
  });
});

describe("claims and signature (SEC-AUTH-02, -03)", () => {
  it.each(["expired", "wrong-iss", "wrong-aud", "tampered"])("ABUSE-06/07/08 %s -> 401", async (kind) => {
    await expectHttpError(requireUser(req(mock.mint({ kind, user: "user" }))), 401, "unauthorized");
  });

  it("ABUSE-01 a token signed by a key not in the JWKS (same kid) -> 401", async () => {
    const attacker = createKeys(mock.keys.kid);
    const t = signJwt(buildClaims({ issuer: mock.issuer, user: "admin", aal: "aal2" }), { keys: attacker });
    await expectHttpError(requireUser(req(t)), 401, "unauthorized");
  });

  it.each([["anon"], ["service_role"]])("ABUSE-08 role claim %s -> 401", async (role) => {
    await expectHttpError(requireUser(req(signCustom(mock, { role }))), 401, "unauthorized");
  });

  it("sub that is not a UUID -> 401; anonymous user -> 401; aud array containing authenticated -> ok", async () => {
    await expectHttpError(requireUser(req(signCustom(mock, { sub: "admin" }))), 401, "unauthorized");
    await expectHttpError(requireUser(req(signCustom(mock, { is_anonymous: true }))), 401, "unauthorized");
    const u = await requireUser(req(signCustom(mock, { aud: ["authenticated", "other"] })));
    expect(u.userId).toBe(TEST_USERS.user.id);
  });

  it("a token without exp -> 401", async () => {
    await expectHttpError(requireUser(req(signCustom(mock, { exp: undefined }))), 401, "unauthorized");
  });

  it("clock tolerance: exp 10 s ago passes (30 s skew), 60 s ago fails", async () => {
    const now = Math.floor(Date.now() / 1000);
    await requireUser(req(signCustom(mock, { exp: now - 10 })));
    await expectHttpError(requireUser(req(signCustom(mock, { exp: now - 60 }))), 401, "unauthorized");
  });

  it("ABUSE-05 jku / jwk headers pointing at attacker keys are never used or fetched", async () => {
    const evil = await countingServer();
    try {
      const attacker = createKeys("attacker-kid");
      const claims = buildClaims({ issuer: mock.issuer, user: "admin", aal: "aal2" });
      const viaJku = signWithHeader(claims, attacker, { kid: "attacker-kid", jku: `${evil.url}/jwks.json` });
      const viaJwk = signWithHeader(claims, attacker, { kid: "attacker-kid", jwk: attacker.jwk });
      const viaX5u = signWithHeader(claims, attacker, { kid: mock.keys.kid, x5u: `${evil.url}/x5u` });
      for (const t of [viaJku, viaJwk, viaX5u]) await expectHttpError(requireUser(req(t)), 401, "unauthorized");
      expect(evil.hits()).toBe(0);
    } finally { await evil.close(); }
  });

  it("unknown kid -> 401 after at most one JWKS refetch per 60 s", async () => {
    await expectHttpError(requireUser(req(mock.mint({ kind: "unknown-kid", user: "user" }))), 401, "unauthorized");
    expect(requestsTo(mock, "/auth/v1/.well-known/jwks.json")).toHaveLength(2); // initial + one refetch
    await expectHttpError(requireUser(req(mock.mint({ kind: "unknown-kid", user: "user" }))), 401, "unauthorized");
    expect(requestsTo(mock, "/auth/v1/.well-known/jwks.json")).toHaveLength(2); // cooldown: no new fetch
  });

  it("ABUSE-10 metadata claiming super_admin changes nothing in the AuthUser", async () => {
    const t = signCustom(mock, { user_metadata: { role: "super_admin" }, app_metadata: { role: "super_admin" }, user_role: "super_admin" });
    const u = await requireUser(req(t));
    expect(Object.keys(u).sort()).toEqual(["aal", "amr", "email", "token", "userId"]);
  });
});

describe("verification modes (SEC-AUTH-05, L-11)", () => {
  it("getuser: valid only when Supabase answers 200 and id === sub", async () => {
    vi.stubEnv("SUPABASE_JWT_VERIFY", "getuser");
    const t = mock.mint({ user: "admin", aal: "aal2" });
    const u = await requireUser(req(t));
    expect(u.userId).toBe(TEST_USERS.admin.id);
    const calls = requestsTo(mock, "/auth/v1/user");
    expect(calls).toHaveLength(1);
    expect(calls[0].headers.apikey).toBe("sb_publishable_TEST_ONLY");
    expect(calls[0].headers.authorization).toBe(`Bearer ${t}`);
    expect(requestsTo(mock, "/auth/v1/.well-known/jwks.json")).toHaveLength(0);
  });

  it("getuser: a signed-out session -> 401", async () => {
    vi.stubEnv("SUPABASE_JWT_VERIFY", "getuser");
    const t = mock.mint({ user: "user" });
    mock.state.sessions.clear();
    await expectHttpError(requireUser(req(t)), 401, "unauthorized");
  });

  it("getuser: a deleted user -> 401", async () => {
    vi.stubEnv("SUPABASE_JWT_VERIFY", "getuser");
    const t = mock.mint({ user: "user" });
    mock.state.users.delete(TEST_USERS.user.id);
    await expectHttpError(requireUser(req(t)), 401, "unauthorized");
  });

  it("getuser: Supabase 500 -> 503 auth_unavailable with Retry-After", async () => {
    vi.stubEnv("SUPABASE_JWT_VERIFY", "getuser");
    mock.state.forced.push({ prefix: "/auth/v1/user", status: 500, body: {}, times: 1 });
    const err = await expectHttpError(requireUser(req(mock.mint({ user: "user" }))), 503, "auth_unavailable");
    expect(err.headers["Retry-After"]).toBeTruthy();
  });

  it("getuser: Supabase answers 200 for another user id -> 401", async () => {
    vi.stubEnv("SUPABASE_JWT_VERIFY", "getuser");
    mock.state.forced.push({ prefix: "/auth/v1/user", status: 200, body: { id: TEST_USERS.admin.id }, times: 1 });
    await expectHttpError(requireUser(req(mock.mint({ user: "user" }))), 401, "unauthorized");
  });

  it("jwks: an empty JWKS -> 503 auth_unavailable", async () => {
    vi.stubEnv("SUPABASE_JWT_VERIFY", "jwks");
    mock.state.jwksMode = "empty";
    await expectHttpError(requireUser(req(mock.mint({ user: "user" }))), 503, "auth_unavailable");
  });

  it("auto: an empty JWKS falls back to getUser", async () => {
    mock.state.jwksMode = "empty";
    const u = await requireUser(req(mock.mint({ user: "user" })));
    expect(u.userId).toBe(TEST_USERS.user.id);
    expect(requestsTo(mock, "/auth/v1/user")).toHaveLength(1);
  });

  it("auto: JWKS endpoint failing -> 503 (fail closed)", async () => {
    mock.state.jwksMode = "error";
    await expectHttpError(requireUser(req(mock.mint({ user: "user" }))), 503, "auth_unavailable");
  });

  it("Supabase unreachable -> 503 auth_unavailable", async () => {
    vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:9");
    await expectHttpError(requireUser(req(mock.mint({ user: "user" }))), 503, "auth_unavailable");
  });

  it("ABUSE-04 a JWKS holding only an oct key is never used (jwks -> 503; HS256 with its kid -> 401)", async () => {
    const jwks = await countingServer((_q, s) => {
      s.writeHead(200, { "content-type": "application/json" });
      s.end(JSON.stringify({ keys: [{ kty: "oct", kid: "oct-1", alg: "HS256", k: Buffer.from("sb_publishable_TEST_ONLY").toString("base64url") }] }));
    });
    try {
      // The issuer must match SUPABASE_URL, so serve the JWKS by pointing SUPABASE_URL at the fake and signing for it.
      vi.stubEnv("SUPABASE_URL", jwks.url);
      vi.stubEnv("SUPABASE_JWT_VERIFY", "jwks");
      const hs = signJwt(buildClaims({ issuer: `${jwks.url}/auth/v1`, user: "admin", aal: "aal2" }), { alg: "HS256", secret: "sb_publishable_TEST_ONLY", kid: "oct-1" });
      await expectHttpError(requireUser(req(hs)), 401, "unauthorized");
      const es = signJwt(buildClaims({ issuer: `${jwks.url}/auth/v1`, user: "admin", aal: "aal2" }), { keys: createKeys("oct-1") });
      await expectHttpError(requireUser(req(es)), 503, "auth_unavailable");
    } finally { await jwks.close(); }
  });

  it("an invalid SUPABASE_JWT_VERIFY -> 503 config_error, no network", async () => {
    vi.stubEnv("SUPABASE_JWT_VERIFY", "none");
    await expectHttpError(requireUser(req(mock.mint({ user: "user" }))), 503, "config_error");
    noNetwork();
  });
});

describe("forceGetUser (Approve, SEC-APPR-02, SEC-AUTH-14)", () => {
  it("adds a getUser call in jwks/auto mode", async () => {
    await requireUser(req(mock.mint({ user: "admin", aal: "aal2" })), { forceGetUser: true });
    expect(requestsTo(mock, "/auth/v1/user")).toHaveLength(1);
  });

  it("a signed-out session passes JWKS alone but fails with forceGetUser", async () => {
    const t = mock.mint({ user: "admin", aal: "aal2" });
    mock.state.sessions.clear(); // sign-out: the JWT is still cryptographically valid until exp
    await requireUser(req(t));
    await expectHttpError(requireUser(req(t), { forceGetUser: true }), 401, "unauthorized");
  });

  it("getuser mode does not call getUser twice", async () => {
    vi.stubEnv("SUPABASE_JWT_VERIFY", "getuser");
    await requireUser(req(mock.mint({ user: "admin", aal: "aal2" })), { forceGetUser: true });
    expect(requestsTo(mock, "/auth/v1/user")).toHaveLength(1);
  });
});

it("never logs the token", async () => {
  const spyW = vi.spyOn(console, "warn");
  const spyE = vi.spyOn(console, "error");
  const t = mock.mint({ kind: "expired", user: "admin" });
  await expectHttpError(requireUser(req(t)), 401, "unauthorized");
  const logged = [...spyW.mock.calls, ...spyE.mock.calls].flat().join(" ");
  expect(logged).not.toContain(t.split(".")[1]);
  expect(logged).not.toContain("sb_publishable_TEST_ONLY");
  spyW.mockRestore(); spyE.mockRestore();
});

it("does not need crypto.randomUUID ids to be anything special", () => {
  expect(crypto.randomUUID()).toMatch(/^[0-9a-f-]{36}$/);
});

describe("D25 / SEC-RL-01: server-side 401 reason; expiry is decided before any network call", () => {
  const reasonOf = async (p) => { try { await p; } catch (e) { expect(e.status).toBe(401); return e.reason; } throw new Error("expected 401"); };
  const network = () => requestsTo(mock, "/auth/v1/").length + requestsTo(mock, "/rest/v1/").length;

  it.each(["auto", "jwks", "getuser"])("mode %s: an expired token -> reason 'expired' with ZERO JWKS/getUser requests", async (mode) => {
    vi.stubEnv("SUPABASE_JWT_VERIFY", mode);
    expect(await reasonOf(requireUser(req(mock.mint({ kind: "expired", user: "admin", aal: "aal2" }))))).toBe("expired");
    expect(await reasonOf(requireUser(req(mock.mint({ kind: "expired", user: "user" })), { forceGetUser: true }))).toBe("expired");
    expect(network()).toBe(0);
  });

  it("a FORGED expired token is also 'expired' and also costs no network call (why skipping it is safe)", async () => {
    const attacker = createKeys(mock.keys.kid);
    const t = signJwt(buildClaims({ issuer: mock.issuer, user: "admin", aal: "aal2", ttl: -600 }), { keys: attacker });
    expect(await reasonOf(requireUser(req(t)))).toBe("expired");
    const unknownKid = signJwt(buildClaims({ issuer: mock.issuer, user: "admin", aal: "aal2", ttl: -600 }), { keys: createKeys("nope") });
    expect(await reasonOf(requireUser(req(unknownKid)))).toBe("expired");
    expect(network()).toBe(0);
  });

  it("exp within the 30 s skew is not expired (goes on to verification)", async () => {
    const now = Math.floor(Date.now() / 1000);
    await requireUser(req(signCustom(mock, { exp: now - 10 })));
    expect(requestsTo(mock, "/auth/v1/.well-known/jwks.json")).toHaveLength(1);
  });

  it("no Authorization header -> reason 'missing', no network", async () => {
    expect(await reasonOf(requireUser(req(null)))).toBe("missing");
    expect(network()).toBe(0);
  });

  it("a token without a numeric exp -> 'invalid', no network", async () => {
    expect(await reasonOf(requireUser(req(signCustom(mock, { exp: undefined }))))).toBe("invalid");
    expect(await reasonOf(requireUser(req(signCustom(mock, { exp: "9999999999" }))))).toBe("invalid");
    expect(network()).toBe(0);
  });

  it.each(["none", "hs256", "tampered", "unknown-kid", "wrong-iss", "wrong-aud"])("unexpired forged or wrong token (%s) -> 'invalid'", async (kind) => {
    // user "user": the mock's "tampered" kind rewrites sub/aal to the admin's, a no-op for an admin token
    expect(await reasonOf(requireUser(req(mock.mint({ kind, user: "user", aal: "aal1" }))))).toBe("invalid");
  });

  it("malformed header, garbage, 9 KB -> 'invalid'; getUser refusal of a live token -> 'invalid'", async () => {
    expect(await reasonOf(requireUser(req(null, { headers: { authorization: "Basic abc" } })))).toBe("invalid");
    expect(await reasonOf(requireUser(req("not a jwt")))).toBe("invalid");
    expect(await reasonOf(requireUser(req(signCustom(mock, { pad: "x".repeat(9000) }))))).toBe("invalid");
    vi.stubEnv("SUPABASE_JWT_VERIFY", "getuser");
    const t = mock.mint({ user: "user" });
    mock.state.sessions.clear();
    expect(await reasonOf(requireUser(req(t)))).toBe("invalid");
  });

  it("the reason never reaches the response body or headers", async () => {
    const { toResponse } = await import("../../netlify/functions/_lib/auth.mts");
    let err; try { await requireUser(req(mock.mint({ kind: "expired", user: "user" }))); } catch (e) { err = e; }
    const r = toResponse(err, "r");
    const text = await r.text();
    expect(JSON.parse(text)).toEqual({ error: "unauthorized", requestId: "r" });
    expect(text).not.toContain("expired");
    expect([...r.headers.values()].join(" ")).not.toContain("expired");
  });
});
