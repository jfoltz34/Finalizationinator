// requireRole / requireConsole / requireStepUp against the A6 Supabase mock: docs/13 §5, docs/07 SEC-AUTH-06..08,
// SEC-APPR-03/04, ABUSE-10, -13, -14, -15, -27.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requireConsole, requireRole, requireStepUp, requireUser, setAuditSink, __setAuditLoaderForTests } from "../../netlify/functions/_lib/auth.mts";
import { TEST_USERS, totp, TEST_PASSWORD } from "../mocks/tokens.mjs";
import { expectHttpError, req, requestsTo, signCustom, startMock, useMockEnv } from "./helpers.mjs";

let mock;
beforeAll(async () => { mock = await startMock(); });
afterAll(async () => { await mock.close(); });
beforeEach(() => useMockEnv(mock));

const userOf = async (opts) => requireUser(req(mock.mint(opts)));
const forceProfiles = (status, body) => mock.state.forced.push({ prefix: "/rest/v1/profiles", status, body, times: 1 });

describe("requireRole: role read live from profiles (SEC-AUTH-06)", () => {
  it("reads id,role for the caller with the publishable key and the user's own JWT", async () => {
    const u = await userOf({ user: "admin", aal: "aal2" });
    expect(await requireRole(u, ["super_admin"], { aal: "aal2" })).toEqual({ role: "super_admin", breakGlass: false });
    const [call] = requestsTo(mock, "/rest/v1/profiles");
    expect(call.search).toBe(`?id=eq.${TEST_USERS.admin.id}&select=id,role`);
    expect(call.headers.apikey).toBe("sb_publishable_TEST_ONLY");
    expect(call.headers.authorization).toBe(`Bearer ${u.token}`);
    expect(call.headers.accept).toBe("application/json");
  });

  it("a user is allowed on user routes and gets 403 forbidden_role on console roles", async () => {
    const u = await userOf({ user: "user" });
    expect((await requireRole(u, ["user", "super_admin"])).role).toBe("user");
    await expectHttpError(requireRole(u, ["super_admin"], { aal: "aal2" }), 403, "forbidden_role"); // role before AAL
  });

  it("ABUSE-10 metadata and extra claims saying super_admin do not grant the role", async () => {
    const t = signCustom(mock, { user_metadata: { role: "super_admin" }, app_metadata: { role: "super_admin" } }, { aal: "aal2" });
    const u = await requireUser(req(t));
    await expectHttpError(requireRole(u, ["super_admin"], { aal: "aal2" }), 403, "forbidden_role");
  });

  it("ABUSE-13 demotion between two requests with the same token -> 403 (never cached)", async () => {
    const u = await userOf({ user: "admin", aal: "aal2" });
    await requireRole(u, ["super_admin"], { aal: "aal2" });
    mock.state.profiles.get(TEST_USERS.admin.id).role = "user";
    await expectHttpError(requireRole(u, ["super_admin"], { aal: "aal2" }), 403, "forbidden_role");
    expect(requestsTo(mock, "/rest/v1/profiles")).toHaveLength(2);
  });

  it("ABUSE-15 no profile row -> 403 forbidden_role, even for user routes", async () => {
    const u = await userOf({ user: "user" });
    mock.state.profiles.delete(TEST_USERS.user.id);
    await expectHttpError(requireRole(u, ["user", "super_admin"]), 403, "forbidden_role");
  });

  it("ABUSE-15 two rows -> 403; another user's row -> 403; role 'admin' -> 403", async () => {
    const u = await userOf({ user: "admin", aal: "aal2" });
    forceProfiles(200, [{ id: TEST_USERS.admin.id, role: "super_admin" }, { id: TEST_USERS.admin.id, role: "super_admin" }]);
    await expectHttpError(requireRole(u, ["super_admin"]), 403, "forbidden_role");
    forceProfiles(200, [{ id: TEST_USERS.user.id, role: "super_admin" }]);
    await expectHttpError(requireRole(u, ["super_admin"]), 403, "forbidden_role");
    mock.state.profiles.get(TEST_USERS.admin.id).role = "admin";
    await expectHttpError(requireRole(u, ["super_admin"]), 403, "forbidden_role");
  });

  it("ABUSE-15 any non-200 from PostgREST (500, 401, 403, 406) -> 503 auth_unavailable; not an array -> 503", async () => {
    const u = await userOf({ user: "admin", aal: "aal2" });
    for (const status of [500, 401, 403, 406]) {
      forceProfiles(status, { message: "x" });
      await expectHttpError(requireRole(u, ["super_admin"]), 503, "auth_unavailable");
    }
    forceProfiles(200, { id: TEST_USERS.admin.id, role: "super_admin" });
    await expectHttpError(requireRole(u, ["super_admin"]), 503, "auth_unavailable");
  });

  it("network error -> 503 (fail closed)", async () => {
    const u = await userOf({ user: "admin", aal: "aal2" });
    vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:9");
    await expectHttpError(requireRole(u, ["super_admin"]), 503, "auth_unavailable");
  });

  it("a bad roles argument is a programming error (500 via toResponse), not an allow", async () => {
    const u = await userOf({ user: "admin", aal: "aal2" });
    await expect(requireRole(u, [])).rejects.toThrow();
    await expect(requireRole(u, ["admin"])).rejects.toThrow();
  });
});

describe("AAL (SEC-AUTH-08, ABUSE-14)", () => {
  it("super_admin at aal1 -> 403 mfa_required", async () => {
    const u = await userOf({ user: "admin", aal: "aal1" });
    await expectHttpError(requireRole(u, ["super_admin"], { aal: "aal2" }), 403, "mfa_required");
  });

  it.each(["False", "0", "no", "", "FALSE"])("REQUIRE_AAL2=%j keeps MFA on", async (v) => {
    vi.stubEnv("REQUIRE_AAL2", v);
    const u = await userOf({ user: "admin", aal: "aal1" });
    await expectHttpError(requireRole(u, ["super_admin"], { aal: "aal2" }), 403, "mfa_required");
  });

  it('REQUIRE_AAL2="false" -> breakGlass: true; strictAal (Approve) still 403', async () => {
    vi.stubEnv("REQUIRE_AAL2", "false");
    const u = await userOf({ user: "admin", aal: "aal1" });
    expect(await requireRole(u, ["super_admin"], { aal: "aal2" })).toEqual({ role: "super_admin", breakGlass: true });
    await expectHttpError(requireRole(u, ["super_admin"], { aal: "aal2", strictAal: true }), 403, "mfa_required");
  });
});

describe("requireConsole", () => {
  it("super_admin + aal2 passes without an audit event", async () => {
    const events = [];
    setAuditSink((e) => { events.push(e); });
    const r = await requireConsole(req(mock.mint({ user: "admin", aal: "aal2" }), { url: "http://localhost:8888/api/agents" }));
    expect(r.role).toBe("super_admin");
    expect(r.breakGlass).toBe(false);
    expect(r.user.userId).toBe(TEST_USERS.admin.id);
    expect(events).toHaveLength(0);
  });

  it("user -> 403 forbidden_role; admin aal1 -> 403 mfa_required; no token -> 401", async () => {
    await expectHttpError(requireConsole(req(mock.mint({ user: "user", aal: "aal2" }))), 403, "forbidden_role");
    await expectHttpError(requireConsole(req(mock.mint({ user: "admin", aal: "aal1" }))), 403, "mfa_required");
    await expectHttpError(requireConsole(req(null)), 401, "unauthorized");
  });

  it("break-glass writes aal2_break_glass (user id, no token/email); a failed audit write denies with 503", async () => {
    vi.stubEnv("REQUIRE_AAL2", "false");
    const events = [];
    setAuditSink((e) => { events.push(e); });
    const token = mock.mint({ user: "admin", aal: "aal1" });
    const r = await requireConsole(req(token, { url: "http://localhost:8888/api/agents" }));
    expect(r.breakGlass).toBe(true);
    await requireConsole(req(token, { url: "http://localhost:8888/api/proposals/prp_01J0000000000000000000000/approve" }));
    await requireConsole(req(token, { url: "http://localhost:8888/api/agents/sloane-x/chat" }));
    expect(events.slice(1).map((e) => e.route)).toEqual(["/api/proposals/:id/approve", "/api/agents/:name/chat"]);
    events.splice(1);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "aal2_break_glass", userId: TEST_USERS.admin.id, role: "super_admin", aal: "aal1", route: "/api/agents" });
    expect(JSON.stringify(events[0])).not.toContain(token.split(".")[1]);
    expect(JSON.stringify(events[0])).not.toContain("@");
    setAuditSink(() => { throw new Error("blobs down"); });
    await expectHttpError(requireConsole(req(token)), 503, "audit_unavailable");
  });

  it("R3-4 break-glass with no audit writer loadable -> 503 audit_unavailable (a log line is not an audit)", async () => {
    vi.stubEnv("REQUIRE_AAL2", "false");
    setAuditSink(null);
    const token = mock.mint({ user: "admin", aal: "aal1" });
    try {
      __setAuditLoaderForTests(async () => { throw new Error("module missing"); });
      await expectHttpError(requireConsole(req(token)), 503, "audit_unavailable");
      __setAuditLoaderForTests(async () => ({})); // loads, but exports no writeAudit
      await expectHttpError(requireConsole(req(token)), 503, "audit_unavailable");
      const seen = [];
      __setAuditLoaderForTests(async () => ({ writeAudit: (e) => { seen.push(e.type); } }));
      expect((await requireConsole(req(token))).breakGlass).toBe(true);
      expect(seen).toEqual(["aal2_break_glass"]);
    } finally { __setAuditLoaderForTests(null); }
  });
});

describe("requireStepUp (D8, SEC-APPR-04, ABUSE-27)", () => {
  const now = () => Math.floor(Date.now() / 1000);

  it("passes with a fresh totp amr entry", async () => {
    const u = await userOf({ user: "admin", aal: "aal2" });
    expect(() => requireStepUp(u, { maxAgeSeconds: 600 })).not.toThrow();
    expect(() => requireStepUp(u)).not.toThrow();
  });

  it("a totp entry 11 minutes old -> 403 step_up_required; 9 minutes -> ok", async () => {
    const old = await userOf({ user: "admin", aal: "aal2", amr: [{ method: "totp", timestamp: now() - 660 }, { method: "password", timestamp: now() - 700 }] });
    expect(() => requireStepUp(old)).toThrow(expect.objectContaining({ status: 403, code: "step_up_required" }));
    const ok = await userOf({ user: "admin", aal: "aal2", amr: [{ method: "totp", timestamp: now() - 540 }] });
    expect(() => requireStepUp(ok, { maxAgeSeconds: 600 })).not.toThrow();
    expect(() => requireStepUp(ok, { maxAgeSeconds: 300 })).toThrow(expect.objectContaining({ code: "step_up_required" }));
  });

  it("password only, no amr, aal1, or a future timestamp -> 403", async () => {
    const pw = await userOf({ user: "admin", aal: "aal2", amr: [{ method: "password", timestamp: now() }] });
    const aal1 = await userOf({ user: "admin", aal: "aal1", amr: [{ method: "totp", timestamp: now() }] });
    const future = await userOf({ user: "admin", aal: "aal2", amr: [{ method: "totp", timestamp: now() + 3600 }] });
    const none = await requireUser(req(signCustom(mock, { amr: undefined }, { user: "admin", aal: "aal2" })));
    for (const u of [pw, aal1, future, none]) expect(() => requireStepUp(u)).toThrow(expect.objectContaining({ status: 403, code: "step_up_required" }));
  });

  it("end to end with the mock MFA flow: password sign-in, then TOTP verify gives a token that passes step-up", async () => {
    const h = { apikey: "sb_publishable_TEST_ONLY", "content-type": "application/json" };
    const s1 = await (await fetch(`${mock.url}/auth/v1/token?grant_type=password`, { method: "POST", headers: h, body: JSON.stringify({ email: TEST_USERS.admin.email, password: TEST_PASSWORD }) })).json();
    const a1 = await requireUser(req(s1.access_token));
    expect(a1.aal).toBe("aal1");
    expect(() => requireStepUp(a1)).toThrow();
    const auth = { ...h, authorization: `Bearer ${s1.access_token}` };
    const f = TEST_USERS.admin.factorId;
    const ch = await (await fetch(`${mock.url}/auth/v1/factors/${f}/challenge`, { method: "POST", headers: auth, body: "{}" })).json();
    const s2 = await (await fetch(`${mock.url}/auth/v1/factors/${f}/verify`, { method: "POST", headers: auth, body: JSON.stringify({ challenge_id: ch.id, code: totp() }) })).json();
    const a2 = await requireUser(req(s2.access_token), { forceGetUser: true });
    expect(a2.aal).toBe("aal2");
    expect((await requireRole(a2, ["super_admin"], { aal: "aal2", strictAal: true })).role).toBe("super_admin");
    expect(() => requireStepUp(a2)).not.toThrow();
  });
});
