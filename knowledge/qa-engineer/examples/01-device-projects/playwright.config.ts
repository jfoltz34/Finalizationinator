import { defineConfig, devices } from '@playwright/test';

const launchOptions = {
  // Sandbox here has Chromium only. Remove this line on a normal dev machine/CI.
  executablePath: process.env.PW_CHROMIUM ?? undefined,
};

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'off' },
  webServer: {
    command: 'node server.mjs',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'], launchOptions } },
    // Real config: { ...devices['iPhone 15'] } runs on WebKit.
    // WebKit is not installed in this sandbox, so emulate the iPhone viewport/UA/touch on Chromium.
    {
      name: 'iphone-15 (chromium-emulated)',
      use: { ...devices['iPhone 15'], browserName: 'chromium', launchOptions },
    },
    { name: 'pixel-7', use: { ...devices['Pixel 7'], launchOptions } },
  ],
});
