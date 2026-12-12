import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: '.', testMatch: '*.spec.ts', reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4174', trace: 'off', serviceWorkers: 'block' },
  webServer: { command: 'node server.mjs', url: 'http://127.0.0.1:4174', reuseExistingServer: !process.env.CI },
  projects: [{ name: 'pixel-7', use: { ...devices['Pixel 7'], launchOptions: { executablePath: process.env.PW_CHROMIUM } } }],
});
