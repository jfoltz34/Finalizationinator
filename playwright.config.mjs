// E2E: desktop Chromium + iPhone 13 and Pixel 7 emulation (all Chromium; WebKit is not used here).
// Mocks (Supabase 54321, Anthropic 54322, GitHub 54323) and the app (npm run start:e2e, on 8888) start as webServers.
// Run: npx playwright test --trace off   (set PW_CHROMIUM=/path/to/chromium where browsers are not installed)
import { defineConfig, devices } from "@playwright/test";
import { TEST_ENV } from "./tests/setup/env.test.mjs";

const launchOptions = { executablePath: process.env.PW_CHROMIUM || undefined };
// `npm run start:e2e` = build with TEST_ENV (webServer.env) + scripts/dev-local.mjs on 8888 (netlify dev does not run in the sandbox).
const appCommand = process.env.PW_APP_COMMAND || "npm run start:e2e";

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "tests/artifacts/test-results",
  // The three mocks are shared, stateful processes, so tests run one at a time (unique data per test, reset where scripted).
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { outputFolder: "tests/artifacts/playwright-report", open: "never" }]] : "list",
  // serviceWorkers "block": the app reloads once when its worker first claims the page, which would race form-filling specs.
  // pwa.spec.mjs and smoke.spec.mjs opt back in with test.use({ serviceWorkers: "allow" }).
  use: { baseURL: "http://localhost:8888", trace: process.env.CI ? "on-first-retry" : "off", serviceWorkers: "block" },
  webServer: [
    { command: "node tests/mocks/start-all.mjs", url: "http://127.0.0.1:54321/__health", reuseExistingServer: !process.env.CI, timeout: 30_000 },
    { command: appCommand, url: "http://localhost:8888", reuseExistingServer: !process.env.CI, timeout: 120_000, env: { ...TEST_ENV } },
  ],
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"], launchOptions } },
    { name: "iphone-13", use: { ...devices["iPhone 13"], browserName: "chromium", launchOptions } },
    { name: "pixel-7", use: { ...devices["Pixel 7"], launchOptions } },
  ],
});
