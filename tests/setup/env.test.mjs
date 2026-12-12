// Test-only environment values (baseline L-7). Dummy values only: nothing here is a real key.
// Imported by vitest (setupFiles) and by playwright.config.mjs. Existing process.env values win, except FORCED_KEYS.
// Quiet port set: E2E_PORT_BASE=9100 moves the app to 9100 and the mocks to 9101 (Supabase), 9102 (Anthropic), 9103 (GitHub),
// so a run never meets other sessions' servers on 8888 and 5432x. Default: 8888 and 54321..54323.
const BASE = Number(process.env.E2E_PORT_BASE || 0);
export const PORTS = BASE
  ? { app: BASE, supabase: BASE + 1, anthropic: BASE + 2, github: BASE + 3 }
  : { app: 8888, supabase: 54321, anthropic: 54322, github: 54323 };
export const APP_URL = `http://localhost:${PORTS.app}`;

export const TEST_ENV = Object.freeze({
  PORT: String(PORTS.app),
  SUPABASE_MOCK_PORT: String(PORTS.supabase),
  ANTHROPIC_MOCK_PORT: String(PORTS.anthropic),
  GITHUB_MOCK_PORT: String(PORTS.github),
  CONTEXT: "dev",
  URL: APP_URL, // the Origin check reads URL (docs/13 §2.5), not SITE_URL
  SITE_URL: APP_URL,
  SUPABASE_URL: `http://127.0.0.1:${PORTS.supabase}`,
  VITE_SUPABASE_URL: `http://127.0.0.1:${PORTS.supabase}`,
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST_ONLY",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST_ONLY",
  SUPABASE_JWT_VERIFY: "auto",
  REQUIRE_AAL2: "true",
  ANTHROPIC_API_KEY: "test-anthropic-key",
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${PORTS.anthropic}`,
  GITHUB_TOKEN: "test-github-token",
  GITHUB_REPO: "test-owner/test-repo",
  GITHUB_API_URL: `http://127.0.0.1:${PORTS.github}`,
  ALLOW_TEST_APPROVE: "1",
});

// These keys decide where secrets and commits could go. They are ALWAYS forced to the loopback test values,
// even when the shell or an .env file already holds something else (e.g. a real token or CONTEXT=production).
export const FORCED_KEYS = ["PORT", "URL", "SITE_URL", "CONTEXT", "SUPABASE_URL", "GITHUB_API_URL", "ANTHROPIC_BASE_URL", "ALLOW_TEST_APPROVE", "GITHUB_TOKEN", "ANTHROPIC_API_KEY", "GITHUB_REPO"]; // the shell may hold real credentials; tests never use them

export function applyTestEnv(target = process.env) {
  const loop = (k) => /^http:\/\/127\.0\.0\.1:\d+$/.test(target[k] ?? ""); // never keep a non-loopback value
  const OWN_MOCK_URLS = target.MOCKS_OWNED === "1" ? ["SUPABASE_URL", "VITE_SUPABASE_URL", "GITHUB_API_URL", "ANTHROPIC_BASE_URL"].filter(loop) : []; // set by tests/setup/global-mocks.mjs
  for (const [k, v] of Object.entries(TEST_ENV)) if (!OWN_MOCK_URLS.includes(k) && (FORCED_KEYS.includes(k) || target[k] === undefined)) target[k] = v;
  return target;
}

applyTestEnv();
