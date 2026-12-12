// Unit + function tests (Vitest, node env). No real Claude, GitHub or Supabase: mocks live in tests/mocks.
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Never read the repo's .env / .env.local (they may hold the real project URL and key): load env files from an empty dir.
  envDir: "tests/setup/envdir",
  test: {
    // Vitest's import.meta.env for src/** code: loopback mock URL and a dummy key. globalSetup replaces the URL with its own random-port mock.
    env: { VITE_SUPABASE_URL: "http://127.0.0.1:54321", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST_ONLY", MODE_TEST: "1" },
    environment: "node",
    include: ["tests/{auth,chat,console}/**/*.test.{mjs,js,ts,mts}"],
    setupFiles: ["tests/setup/env.test.mjs"],
    globalSetup: ["tests/setup/global-mocks.mjs"],
    testTimeout: 15_000,
    unstubEnvs: true,
  },
});
