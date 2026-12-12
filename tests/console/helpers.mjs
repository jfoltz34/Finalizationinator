// Shared helpers for tests/console (C1). Each test FILE starts its own A6 mocks on random loopback ports, so
// files can run in parallel with tests/chat and tests/auth (which use the shared 54321-54323 mocks) without
// fighting over scripted replies, GitHub state or profile roles. Dummy values only (baseline L-7).
import { vi } from "vitest";
import { startSupabaseMock } from "../mocks/supabase-mock.mjs";
import { startAnthropicMock } from "../mocks/anthropic-mock.mjs";
import { startGitHubMock, DEFAULT_SEED } from "../mocks/github-mock.mjs";
import { TEST_USERS } from "../mocks/tokens.mjs";
import { buildAgents, startBlobs, stopBlobs, readSse } from "../chat/helpers.mjs";

export { buildAgents, readSse, TEST_USERS, DEFAULT_SEED };
export const ORIGIN = "http://localhost:8888";
export const ADMIN_ID = TEST_USERS.admin.id;

export const SEED = {
  ...DEFAULT_SEED,
  "data/rules/jp.json": "{\n  \"country\": \"JP\",\n  \"requirements\": []\n}\n",
  "docs/guide.md": "# Guide\n\nLine one.\nLine two.\n",
};

// W5 item 12: never let a real key from the shell reach a test, even a loopback mock. Set at import time, so these
// dummies are also what vi.unstubAllEnvs() restores to.
process.env.GITHUB_TOKEN = "test-github-token";
process.env.ANTHROPIC_API_KEY = "test-anthropic-key";

/** Starts Blobs + the three mocks; returns { supa, anth, gh, stop, env() }. Call env() in beforeEach (unstubEnvs resets stubs). */
export async function startConsoleWorld() {
  await startBlobs();
  const supa = await startSupabaseMock({ port: 0 });
  const anth = await startAnthropicMock({ port: 0 });
  const gh = await startGitHubMock({ port: 0, files: SEED });
  const auth = await import("../../netlify/functions/_lib/auth.mts");
  const config = await import("../../netlify/functions/_lib/config.mts");
  return {
    supa, anth, gh,
    env(extra = {}) {
      const vars = {
        CONTEXT: "dev", URL: ORIGIN, SITE_URL: ORIGIN,
        SUPABASE_URL: supa.url, SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST_ONLY", SUPABASE_JWT_VERIFY: "auto", REQUIRE_AAL2: "true",
        ANTHROPIC_BASE_URL: anth.url, ANTHROPIC_API_KEY: "test-anthropic-key",
        GITHUB_API_URL: gh.url, GITHUB_TOKEN: "test-github-token", GITHUB_REPO: "test-owner/test-repo",
        ALLOW_TEST_APPROVE: "1",
        ...extra,
      };
      for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
      config.__resetConfigCacheForTests();
      auth.__resetAuthCachesForTests();
    },
    tokens: {
      admin2: (amr) => supa.mint({ user: "admin", aal: "aal2", ...(amr ? { amr } : {}) }),
      admin1: () => supa.mint({ user: "admin", aal: "aal1" }),
      user: () => supa.mint({ user: "user", aal: "aal1" }),
      staleStepUp: () => {
        const old = Math.floor(Date.now() / 1000) - 700;
        return supa.mint({ user: "admin", aal: "aal2", amr: [{ method: "totp", timestamp: old }, { method: "password", timestamp: old }] });
      },
      noTotp: () => supa.mint({ user: "admin", aal: "aal2", amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) }] }),
    },
    /** Rate-limit counters are per user per hour; tests reset them so the 10/h approve limit doesn't leak between cases. */
    async clearRateLimits() {
      const { getStore } = await import("@netlify/blobs");
      const store = getStore({ name: "ratelimit", consistency: "strong" });
      const { blobs } = await store.list();
      await Promise.all(blobs.map((b) => store.delete(b.key)));
    },
    setRole(id, role) { const p = supa.state.profiles.get(id); if (p) p.role = role; },
    async stop() { await Promise.all([supa.close(), anth.close(), gh.close()]); await stopBlobs(); },
  };
}

let n = 0;
export const ctx = (params = {}, ip = "127.0.0.20") => ({ requestId: `req-c1-${Date.now()}-${++n}`, ip, params });

export function post(path, body, { token, origin = ORIGIN, headers = {}, raw } = {}) {
  const h = { "content-type": "application/json", ...headers };
  if (origin) h.origin = origin;
  if (token) h.authorization = `Bearer ${token}`;
  return new Request(`${ORIGIN}${path}`, { method: "POST", headers: h, body: raw ?? JSON.stringify(body) });
}

export function get(path, token) {
  return new Request(`${ORIGIN}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
}

export function expectStdHeaders(expect, res) {
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("content-type")).toMatch(/^application\/json/);
  expect(res.headers.get("x-request-id")).toBeTruthy();
}

/** GitHub mock: commits since the seed (each with message and changed paths) and the PATCH requests it saw. */
export const ghCommits = (gh) => gh.commits();
export const ghPatches = (gh) => gh.state.requests.filter((r) => r.method === "PATCH");
