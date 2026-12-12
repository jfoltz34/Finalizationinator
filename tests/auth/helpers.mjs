// Shared helpers for tests/auth/**. Each test file starts its OWN in-process A6 Supabase mock on a random port,
// so auth tests can change roles, sessions and forced responses without racing tests in tests/chat or tests/console.
// Dummy values only (baseline L-7).
import http from "node:http";
import { vi } from "vitest";
import { startSupabaseMock } from "../mocks/supabase-mock.mjs";
import { TEST_USERS, buildClaims, signJwt } from "../mocks/tokens.mjs";
import { __resetAuthCachesForTests, setAuditSink } from "../../netlify/functions/_lib/auth.mts";
import { __resetConfigCacheForTests } from "../../netlify/functions/_lib/config.mts";

export { TEST_USERS };

export async function startMock() {
  return startSupabaseMock({ port: 0 });
}

/** Point the auth lib at `mock` with the test env; call in beforeEach (vitest unstubs env after each test). */
export function useMockEnv(mock, extra = {}) {
  vi.stubEnv("CONTEXT", "dev");
  vi.stubEnv("SUPABASE_URL", mock.url);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_TEST_ONLY");
  vi.stubEnv("SUPABASE_JWT_VERIFY", "auto");
  vi.stubEnv("REQUIRE_AAL2", "true");
  for (const [k, v] of Object.entries(extra)) vi.stubEnv(k, v);
  mock.reset();
  __resetAuthCachesForTests();
  __resetConfigCacheForTests();
  setAuditSink(() => {}); // tests that care install their own sink
}

export function req(token, { method = "GET", url = "http://localhost:8888/api/me", headers = {} } = {}) {
  const h = new Headers(headers);
  if (token !== undefined && token !== null) h.set("authorization", `Bearer ${token}`);
  return new Request(url, { method, headers: h });
}

/** Sign arbitrary claims with the mock's real key (for role/aud/metadata/aal abuse cases) and register its session. */
export function signCustom(mock, overrides = {}, { user = "user", aal = "aal1", header = {} } = {}) {
  const claims = { ...buildClaims({ issuer: mock.issuer, user, aal }), ...overrides };
  for (const [k, v] of Object.entries(overrides)) if (v === undefined) delete claims[k];
  let token;
  if (Object.keys(header).length === 0) token = signJwt(claims, { keys: mock.keys });
  else token = signWithHeader(claims, mock.keys, header);
  mock.state.sessions.set(claims.session_id, { userId: claims.sub, aal: claims.aal ?? "aal1" });
  return token;
}

import crypto from "node:crypto";
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
export function signWithHeader(claims, keys, header) {
  const h = { alg: "ES256", typ: "JWT", kid: keys.kid, ...header };
  const input = `${b64u(h)}.${b64u(claims)}`;
  const sig = crypto.sign("sha256", Buffer.from(input), { key: keys.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${input}.${sig}`;
}

/** Requests the mock received (excludes /__test). */
export const requestsTo = (mock, prefix) => mock.state.requests.filter((r) => r.path.startsWith(prefix));

/** Expect an HttpError with status + code. */
export async function expectHttpError(promiseOrFn, status, code) {
  let err;
  try { await (typeof promiseOrFn === "function" ? promiseOrFn() : promiseOrFn); } catch (e) { err = e; }
  if (!err) throw new Error(`expected HttpError ${status} ${code}, got success`);
  if (err.status !== status || err.code !== code) throw new Error(`expected ${status} ${code}, got ${err.status} ${err.code} (${err.name})`);
  return err;
}

/** A tiny HTTP server that counts hits (attacker jku host, custom JWKS). */
export async function countingServer(handler = (_req, res) => { res.writeHead(200, { "content-type": "application/json" }); res.end("{}"); }) {
  let hits = 0;
  const server = http.createServer((rq, rs) => { hits++; handler(rq, rs); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, hits: () => hits, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}
