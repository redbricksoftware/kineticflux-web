import { test, expect, type BrowserContext } from '@playwright/test';

// ---------------------------------------------------------------------------
// 11-rbac.spec.ts
//
// Covers unauthenticated access guard:
//   - Visiting /admin/users without a session redirects to /login
//   - Visiting /flows without a session redirects to /login
//   - Visiting /home without a session redirects to /login
//   - Visiting /secrets without a session redirects to /login
//
// These tests use an EMPTY storageState (no cookies) so they bypass the
// default superadmin.json storageState defined in playwright.live.config.ts.
// ---------------------------------------------------------------------------

// Use a fresh, empty browser context for all tests in this file.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('RBAC — unauthenticated access guard', () => {
  const PROTECTED_ROUTES = [
    '/admin/users',
    '/admin/organizations',
    '/admin/component-ai-metadata',
    '/admin/templates',
    '/admin/assist-config',
    '/admin/token-svc',
    '/flows',
    '/home',
    '/logs',
    '/schedules',
    '/secrets',
    '/settings/profile',
  ];

  for (const route of PROTECTED_ROUTES) {
    test(`${route} redirects unauthenticated user to /login`, async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
    });
  }

  test('login page is accessible without session', async ({ page }) => {
    await page.goto('/login');
    // Should render the login form, not redirect anywhere else.
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByLabel(/email or username/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByLabel(/password/i)).toBeVisible();
  });

  test('invalid credentials shows error on /login', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/email or username/i).fill('notareal@user.example');
    await page.getByLabel(/password/i).fill('WrongPassword123!');
    await page.getByRole('button', { name: /sign in/i }).click();

    // Should stay on /login and show an error message.
    await expect(page).toHaveURL(/\/login/, { timeout: 5_000 });
    await expect(
      page.getByRole('alert').or(page.getByText(/invalid|incorrect|unauthorized/i)),
    ).toBeVisible({ timeout: 5_000 });
  });
});
