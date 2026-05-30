import { test as base, expect } from '@playwright/test';

// svc issues single-use refresh tokens (rotated on every /auth/refresh_token
// hit). That makes storageState-based auth one-shot: the first test that
// triggers a refresh invalidates the cookie for every subsequent test.
//
// Workaround: every test logs in fresh via the UI before its body runs. Slower
// (~1s/test) but reliable.

export const test = base.extend({
  page: async ({ page }, provide) => {
    const password = process.env.KF_TEST_PASSWORD;
    if (!password) {
      throw new Error('KF_TEST_PASSWORD env var required for live e2e tests.');
    }
    const email = process.env.KF_TEST_EMAIL ?? 'bryce@redbricksoftware.com';

    await page.goto('/login');
    await page.getByLabel(/email or username/i).fill(email);
    await page.getByLabel(/password/i).fill(password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((url) => !url.pathname.includes('/login'), {
      timeout: 15_000,
    });

    await provide(page);
  },
});

export { expect };
