import { defineConfig, devices } from '@playwright/test';

// Real-stack Playwright config. Runs against the isolated loopback stack started
// by e2e/real/run.sh (Postgres, Redis, Vault, Mailpit, svc, sse-gateway, worker,
// web app, and loopback vendor stub).
export default defineConfig({
  testDir: './e2e/real',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report-real', open: 'never' }],
  ],
  use: {
    baseURL: process.env.KF_E2E_WEB_URL ?? 'http://127.0.0.1:15173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
