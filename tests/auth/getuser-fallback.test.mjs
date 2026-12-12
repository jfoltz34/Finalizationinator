// Function-level replacement for the e2e "getUser fallback" fixme (tests/e2e/api-authz.spec.mjs), with a COLD
// JWKS cache per test (useMockEnv resets it). docs/13 §5, docs/07 SEC-AUTH-05. Loopback mocks only.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "../../netlify/functions/_lib/auth.mts";
import { TEST_USERS, expectHttpError, req, requestsTo, startMock, useMockEnv } from "./helpers.mjs";

let mock;
let urls;
beforeAll(async () => { mock = await startMock(); });
afterAll(async () => { await mock.close(); });
beforeEach(() => {
  useMockEnv(mock); // also clears the JWKS cache: every test starts cold
  urls = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    urls.push(String(input instanceof Request ? input.url : input));
    return real(input, init);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const u of urls) {
    const { hostname } = new URL(u);
    expect(hostname, u).toBe("127.0.0.1"); // never the live project or any *.supabase.co
    expect(u).not.toMatch(/supabase\.co/);
  }
});

const forceUser = (status, body) => mock.state.forced.push({ prefix: "/auth/v1/user", status, body, times: 1 });

describe("auto mode, cold JWKS cache", () => {
  it("JWKS without asymmetric keys -> getUser path (200 -> the user)", async () => {
    mock.state.jwksMode = "empty";
    const u = await requireUser(req(mock.mint({ user: "admin", aal: "aal2" })));
    expect(u.userId).toBe(TEST_USERS.admin.id);
    expect(requestsTo(mock, "/auth/v1/.well-known/jwks.json")).toHaveLength(1);
    expect(requestsTo(mock, "/auth/v1/user")).toHaveLength(1);
  });

  it("JWKS endpoint ERROR -> 503 auth_unavailable, and getUser is NOT tried (fail closed by design, D1)", async () => {
    mock.state.jwksMode = "error";
    await expectHttpError(requireUser(req(mock.mint({ user: "user" }))), 503, "auth_unavailable");
    expect(requestsTo(mock, "/auth/v1/user")).toHaveLength(0);
  });

  it("getUser 403 session_not_found (signed-out session, mock realism) -> 401 unauthorized, reason invalid", async () => {
    mock.state.jwksMode = "empty";
    forceUser(403, { code: 403, error_code: "session_not_found", msg: "Session from session_id claim in JWT does not exist" });
    const err = await expectHttpError(requireUser(req(mock.mint({ user: "user" }))), 401, "unauthorized");
    expect(err.reason).toBe("invalid");
  });

  it("a real sign-out (no forcing) -> the mock's getUser refuses -> 401", async () => {
    mock.state.jwksMode = "empty";
    const t = mock.mint({ user: "user" });
    await fetch(`${mock.url}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey: "sb_publishable_TEST_ONLY", authorization: `Bearer ${t}` } });
    await expectHttpError(requireUser(req(t)), 401, "unauthorized");
  });

  it("getUser 429 -> 503 auth_unavailable with Retry-After", async () => {
    mock.state.jwksMode = "empty";
    forceUser(429, { code: 429, error_code: "over_request_rate_limit", msg: "rate" });
    const err = await expectHttpError(requireUser(req(mock.mint({ user: "user" }))), 503, "auth_unavailable");
    expect(err.headers["Retry-After"]).toBeTruthy();
  });
});

describe("getuser mode and Approve's forceGetUser, cold cache", () => {
  it.each([["getuser mode", "getuser", {}], ["auto + forceGetUser", "auto", { forceGetUser: true }]])("%s: 403 session_not_found -> 401; 429 -> 503", async (_n, mode, opts) => {
    vi.stubEnv("SUPABASE_JWT_VERIFY", mode);
    forceUser(403, { code: 403, error_code: "session_not_found", msg: "x" });
    await expectHttpError(requireUser(req(mock.mint({ user: "admin", aal: "aal2" })), opts), 401, "unauthorized");
    forceUser(429, { code: 429, error_code: "over_request_rate_limit", msg: "x" });
    await expectHttpError(requireUser(req(mock.mint({ user: "admin", aal: "aal2" })), opts), 503, "auth_unavailable");
    expect((await requireUser(req(mock.mint({ user: "admin", aal: "aal2" })), opts)).userId).toBe(TEST_USERS.admin.id);
  });
});
