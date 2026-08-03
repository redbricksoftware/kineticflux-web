import { test as base, expect } from '@playwright/test';
import { loginAs } from './ga-helpers';

// svc issues single-use refresh tokens (rotated on every /auth/refresh_token
// hit). That makes storageState-based auth one-shot: the first test that
// triggers a refresh invalidates the cookie for every subsequent test.
//
// Workaround: every test logs in fresh via the UI before its body runs. Slower
// (~1s/test) but reliable. loginAs retries on auth-throttle (429) so the suite
// survives a throttled dev stack; for fast clean runs, start svc with
// NODE_ENV=test (disables the auth rate-limit — see svc app.module skipIf).
//
// Default account is the super-admin (KF_TEST_EMAIL). Per-role specs override
// with their own loginAs(ROLE_ACCOUNTS.<role>) + an empty storageState.

export const test = base.extend({
  page: async ({ page }, provide) => {
    const password = process.env.KF_TEST_PASSWORD;
    // Same whitespace-only footgun as ga-helpers.ts's SHARED_TEST_PASSWORD
    // guard (WEB-SEC-027 minor): `!password` alone would treat
    // KF_TEST_PASSWORD='   ' as "set" since a non-empty string is truthy.
    if (!password || password.trim().length === 0) {
      throw new Error('KF_TEST_PASSWORD env var required for live e2e tests.');
    }
    const email = process.env.KF_TEST_EMAIL ?? 'bryce@redbricksoftware.com';

    await loginAs(page, email, password);
    await provide(page);
  },
});

export { expect };
