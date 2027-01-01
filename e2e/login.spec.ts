import { test, expect } from '@playwright/test';

// ---------------------------------------------------------------------------
// login.spec.ts — CI-gated MOCKED coverage of the login critical journey
// (WEB-QUAL-034). Mirrors e2e/live/11-rbac.spec.ts + e2e/live/15-auth.spec.ts's
// login-adjacent cases, but runs against MSW (no backend) so it's part of the
// default `npm run e2e` CI job rather than the manual `e2e:live` suite.
//
// Login credentials come from src/mocks/fixtures/users.ts (MOCK_PASSWORD =
// 'password' for every fixture user).
// ---------------------------------------------------------------------------

test.describe('Login (mocked)', () => {
  test('login page renders without a session', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByLabel(/email or username/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
  });

  test('invalid credentials shows an inline error and stays on /login', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/email or username/i).fill('bryce@acme.com');
    await page.getByLabel(/password/i).fill('WrongPassword123!');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/login/, { timeout: 5_000 });
    await expect(
      page.getByRole('alert').or(page.getByText(/invalid|incorrect|unauthorized/i)),
    ).toBeVisible({ timeout: 5_000 });
  });

  test('valid credentials sign in and leave /login', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/email or username/i).fill('bryce@acme.com');
    await page.getByLabel(/password/i).fill('password');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });
  });

  test('an inactive fixture account cannot log in', async ({ page }) => {
    // eve@globex.com has isAccountActive: false in the mock fixture — the
    // auth handler rejects it the same way it rejects a wrong password
    // (401 Invalid credentials), so this doubles as a check that account
    // deactivation is enforced at login, not just post-login.
    await page.goto('/login');
    await page.getByLabel(/email or username/i).fill('eve@globex.com');
    await page.getByLabel(/password/i).fill('password');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/login/, { timeout: 5_000 });
    await expect(
      page.getByRole('alert').or(page.getByText(/invalid|incorrect|unauthorized/i)),
    ).toBeVisible({ timeout: 5_000 });
  });

  test('a protected route redirects to /login with a redirect param, and login lands back on it', async ({ page }) => {
    await page.goto('/flows');
    await expect(page).toHaveURL(/\/login\?redirect=/, { timeout: 10_000 });

    await page.getByLabel(/email or username/i).fill('bryce@acme.com');
    await page.getByLabel(/password/i).fill('password');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/flows$/, { timeout: 10_000 });
  });

  test('logout via the user menu returns to /login and clears session and tab storage', async ({ page }) => {
    const logoutPaths: string[] = [];
    page.on('request', (req) => {
      if (req.method() === 'POST' && new URL(req.url()).pathname === '/auth/logout') {
        logoutPaths.push('/auth/logout');
      }
    });

    await page.goto('/login');
    await page.getByLabel(/email or username/i).fill('bryce@acme.com');
    await page.getByLabel(/password/i).fill('password');
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });

    await page.evaluate(() => {
      sessionStorage.setItem('kf_org_name:test-org', 'Acme Corp');
      sessionStorage.setItem('kf_test_run_input:flow1:t1', '{"hello":"world"}');
    });

    await page.getByRole('button', { name: /user menu/i }).click();
    await page.getByRole('menuitem', { name: /log out/i }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });

    expect(logoutPaths).toEqual(['/auth/logout']);
    const remainingKeys = await page.evaluate(() => ({
      orgName: sessionStorage.getItem('kf_org_name:test-org'),
      testInput: sessionStorage.getItem('kf_test_run_input:flow1:t1'),
    }));
    expect(remainingKeys).toEqual({ orgName: null, testInput: null });

    // Protected route now bounces back to /login — the server-side session
    // (mock refresh cookie) was actually cleared, not just client state.
    await page.goto('/home');
    await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
  });
});
