// Vitest globalSetup: start OWN mocks on random ports for every run and point the test environment at them.
// Never reuses mocks that already listen on 54321-54323 (other sessions' runs share those and made the suite flaky).
// Workers inherit process.env from this process, and tests/setup/env.test.mjs leaves these three URLs alone when MOCKS_OWNED=1.
import { startAll } from "../mocks/start-all.mjs";

let running;
export async function setup() {
  running = await startAll({ random: true });
  process.env.SUPABASE_URL = running.supabase.url;
  process.env.VITE_SUPABASE_URL = running.supabase.url;
  process.env.ANTHROPIC_BASE_URL = running.anthropic.url;
  process.env.GITHUB_API_URL = running.github.url;
  process.env.MOCK_ANTHROPIC_URL = running.anthropic.url; // for helpers that must not read ANTHROPIC_BASE_URL (tests stub it)
  process.env.MOCKS_OWNED = "1";
}
export async function teardown() { await running?.stop(); delete process.env.MOCKS_OWNED; }
