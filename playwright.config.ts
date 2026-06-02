import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // The default config is the MOCKED / no-backend suite (MSW via VITE_USE_MOCKS
  // in the webServer below). The `e2e/live/**` specs require a real svc + DB +
  // Redis stack and run exclusively under `playwright.live.config.ts`
  // (`npm run e2e:live`); ignore them here so `npm run e2e` is CI-safe.
  testIgnore: '**/live/**',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    // Use a dedicated port (5174) so a developer's running `npm run dev` on
    // 5173 (without VITE_USE_MOCKS) is not silently reused without MSW.
    command: 'npm run dev -- --port 5174',
    url: 'http://localhost:5174',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      VITE_USE_MOCKS: 'true',
      // Point the API base at the webServer's own origin. This satisfies the
      // eval-svc-ui / token-svc-ui providers (which require an ABSOLUTE http(s)
      // baseURL) while keeping every request same-origin so the MSW handlers —
      // registered with relative paths like `/auth/login` — match. Without it
      // an unset base yields a relative `/admin/eval-svc` that EvalSvcProvider
      // rejects, and a `localhost:3000` base (dev's .env.development.local)
      // makes MSW miss every request. Mocked e2e is no-DB / no-backend.
      VITE_API_BASE_URL: 'http://localhost:5174',
    },
  },
});
