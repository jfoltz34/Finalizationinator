// Unit + function tests (Vitest, node env). No real Claude, GitHub or Supabase: mocks live in tests/mocks.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/{auth,chat,console}/**/*.test.{mjs,js,ts,mts}"],
    setupFiles: ["tests/setup/env.test.mjs"],
    globalSetup: ["tests/setup/global-mocks.mjs"],
    testTimeout: 15_000,
    unstubEnvs: true,
  },
});
