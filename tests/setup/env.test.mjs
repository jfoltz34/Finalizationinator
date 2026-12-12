// Test-only environment values (baseline L-7). Dummy values only: nothing here is a real key.
// Imported by vitest (setupFiles) and by playwright.config.mjs. Existing process.env values win, except FORCED_KEYS.
export const TEST_ENV = Object.freeze({
  CONTEXT: "dev",
  URL: "http://localhost:8888", // the Origin check reads URL (docs/13 §2.5), not SITE_URL
  SITE_URL: "http://localhost:8888",
  SUPABASE_URL: "http://127.0.0.1:54321",
  VITE_SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST_ONLY",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST_ONLY",
  SUPABASE_JWT_VERIFY: "auto",
  REQUIRE_AAL2: "true",
  ANTHROPIC_API_KEY: "test-anthropic-key",
  ANTHROPIC_BASE_URL: "http://127.0.0.1:54322",
  GITHUB_TOKEN: "test-github-token",
  GITHUB_REPO: "test-owner/test-repo",
  GITHUB_API_URL: "http://127.0.0.1:54323",
  ALLOW_TEST_APPROVE: "1",
});

// These keys decide where secrets and commits could go. They are ALWAYS forced to the loopback test values,
// even when the shell or an .env file already holds something else (e.g. a real token or CONTEXT=production).
export const FORCED_KEYS = ["CONTEXT", "SUPABASE_URL", "GITHUB_API_URL", "ANTHROPIC_BASE_URL", "ALLOW_TEST_APPROVE", "GITHUB_TOKEN", "ANTHROPIC_API_KEY", "GITHUB_REPO"]; // the shell may hold real credentials; tests never use them

export function applyTestEnv(target = process.env) {
  for (const [k, v] of Object.entries(TEST_ENV)) if (FORCED_KEYS.includes(k) || target[k] === undefined) target[k] = v;
  return target;
}

applyTestEnv();
