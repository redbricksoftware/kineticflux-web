import { defineConfig, devices } from '@playwright/test';

// Live-stack Playwright config — drives the real Vite dev server (port 5173)
// against a real svc on :3000 (not MSW). Used by the pre-launch audit suite.
//
// Run: KF_TEST_PASSWORD='...' npm run e2e:live
//
// The mock-mode config (playwright.config.ts) stays unchanged for fast UI-only
// regression checks against MSW handlers.

export default defineConfig({
  testDir: './e2e/live',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report-live', open: 'never' }],
    ['json', { outputFile: 'playwright-report-live/results.json' }],
  ],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      // Provisions the RBAC role accounts + cross-org fixtures (idempotent).
      // Runs once before chromium; self-heals after a DB reset.
      name: 'seed',
      testMatch: /seed\.setup\.ts/,
    },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['seed'],
    },
  ],
  // Reuses an already-running dev server on 5173. Bryce starts svc + web
  // himself; the suite refuses to silently spin up a second instance.
  webServer: {
    command: 'true',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 5_000,
  },
});
