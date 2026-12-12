import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  outputDir: './node_modules/.cache/playwright-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  timeout: 60_000,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:3173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], reducedMotion: 'reduce' } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'], reducedMotion: 'reduce' } },
  ],
  webServer: {
    command: 'pnpm exec next build && pnpm exec next start --hostname 127.0.0.1 --port 3173',
    url: 'http://127.0.0.1:3173',
    reuseExistingServer: false,
    timeout: 180_000,
    env: { API_ORIGIN: 'http://127.0.0.1:3001', PLAYWRIGHT_E2E: 'true' },
  },
});
