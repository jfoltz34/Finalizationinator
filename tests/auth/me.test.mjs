// GET /api/me (docs/13 §4.2, SEC-AUTH-07) against the A6 Supabase mock.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import me, { config } from "../../netlify/functions/me.mts";
import { TEST_USERS, req, startMock, useMockEnv } from "./helpers.mjs";
import { startBlobs, stopBlobs } from "../chat/helpers.mjs"; // me.mts applies the read + authfail rate limits (Blobs)

let mock;
beforeAll(async () => { await startBlobs(); mock = await startMock(); });
afterAll(async () => { await mock.close(); await stopBlobs(); });
beforeEach(() => useMockEnv(mock));

const call = (token, opts) => me(req(token, opts), { requestId: "req-me-1" });

describe("GET /api/me", () => {
  it("routes /api/me", () => expect(config.path).toBe("/api/me"));

  it("user: 200 with exactly {userId, role, aal, mfaRequired}, no-store, no email", async () => {
    const r = await call(mock.mint({ user: "user" }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body).toEqual({ userId: TEST_USERS.user.id, role: "user", aal: "aal1", mfaRequired: false });
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-request-id")).toBe("req-me-1");
  });

  it("super_admin at aal1 -> mfaRequired true; at aal2 -> false", async () => {
    expect(await (await call(mock.mint({ user: "admin", aal: "aal1" }))).json()).toMatchObject({ role: "super_admin", aal: "aal1", mfaRequired: true });
    expect(await (await call(mock.mint({ user: "admin", aal: "aal2" }))).json()).toMatchObject({ role: "super_admin", aal: "aal2", mfaRequired: false });
  });

  it('REQUIRE_AAL2="false" -> mfaRequired false for an aal1 super_admin', async () => {
    vi.stubEnv("REQUIRE_AAL2", "false");
    expect((await (await call(mock.mint({ user: "admin", aal: "aal1" }))).json()).mfaRequired).toBe(false);
  });

  it("the role is the table's, not a claim's (ABUSE-10)", async () => {
    mock.state.profiles.get(TEST_USERS.admin.id).role = "user";
    expect((await (await call(mock.mint({ user: "admin", aal: "aal2" }))).json()).role).toBe("user");
  });

  it("no token -> 401 {error:'unauthorized', requestId}", async () => {
    const r = await call(null);
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "unauthorized", requestId: "req-me-1" });
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("no profile row -> 403 forbidden_role", async () => {
    mock.state.profiles.delete(TEST_USERS.user.id);
    const r = await call(mock.mint({ user: "user" }));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: "forbidden_role", requestId: "req-me-1" });
  });

  it("POST -> 405 with Allow: GET", async () => {
    const r = await call(mock.mint({ user: "user" }), { method: "POST" });
    expect(r.status).toBe(405);
    expect(r.headers.get("allow")).toBe("GET");
    expect((await r.json()).error).toBe("method_not_allowed");
  });

  it("profiles unavailable -> 503 auth_unavailable with Retry-After", async () => {
    mock.state.forced.push({ prefix: "/rest/v1/profiles", status: 500, body: {}, times: 1 });
    const r = await call(mock.mint({ user: "user" }));
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBeTruthy();
    expect((await r.json()).error).toBe("auth_unavailable");
  });

  it("works without a Netlify context (local runner): generates a requestId", async () => {
    const r = await me(req(mock.mint({ user: "user" })));
    expect(r.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });
});
