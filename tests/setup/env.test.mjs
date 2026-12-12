// Test-only environment values (baseline L-7). Dummy values only: nothing here is a real key.
// Imported by vitest (setupFiles) and by playwright.config.mjs. Existing process.env values win.
export const TEST_ENV = Object.freeze({
  CONTEXT: "dev",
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

export function applyTestEnv(target = process.env) {
  for (const [k, v] of Object.entries(TEST_ENV)) if (target[k] === undefined) target[k] = v;
  return target;
}

applyTestEnv();
