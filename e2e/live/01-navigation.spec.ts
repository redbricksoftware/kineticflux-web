import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';
import { getOrgId } from './helpers/auth';

// ---------------------------------------------------------------------------
// 01-navigation.spec.ts
//
// Visit every authenticated route that does NOT require a dynamic :id param.
// For each route:
//   - Page navigates without a hard redirect to /login
//   - No "Something went wrong" error boundary text appears
//   - No console errors
//   - No 5xx responses
// Routes that require a real :flowId / :userId / :orgId sub-resource are
// exercised in their own spec files.
// ---------------------------------------------------------------------------

test.describe('Navigation — authenticated route smoke', () => {
  // Static routes that can be visited without dynamic IDs.
  const STATIC_ROUTES = [
    '/home',
    '/flows',
    '/logs',
    '/secrets',
    '/settings/profile',
    '/admin/users',
    '/admin/organizations',
    '/admin/component-ai-metadata',
    '/admin/templates',
    '/admin/assist-config',
    '/admin/token-svc',
  ];

  for (const route of STATIC_ROUTES) {
    test(`${route} renders without errors`, async ({ page }) => {
      const diag = attachDiagnostics(page);

      await page.goto(route);

      // Must not bounce to login.
      await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });

      // Must not show an error boundary.
      await expect(
        page.getByText(/Something went wrong/i),
      ).not.toBeVisible();

      // Body must be visible (basic render check).
      await expect(page.locator('body')).toBeVisible();

      expect(
        diag.consoleErrors,
        `console errors on ${route}:\n${diag.consoleErrors.join('\n')}`,
      ).toHaveLength(0);
      expect(
        diag.networkErrors,
        `5xx on ${route}:\n${diag.networkErrors.join('\n')}`,
      ).toHaveLength(0);
    });
  }

  test('/organizations/:orgId/settings/assist renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const orgId = await getOrgId(page);

    await page.goto(`/organizations/${orgId}/settings/assist`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/Something went wrong/i)).not.toBeVisible();
    await expect(page.locator('body')).toBeVisible();

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/organizations/:orgId/settings/usage renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const orgId = await getOrgId(page);

    await page.goto(`/organizations/${orgId}/settings/usage`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/Something went wrong/i)).not.toBeVisible();
    await expect(page.locator('body')).toBeVisible();

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/organizations/:orgId/settings/connectors renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const orgId = await getOrgId(page);

    await page.goto(`/organizations/${orgId}/settings/connectors`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/Something went wrong/i)).not.toBeVisible();
    await expect(page.locator('body')).toBeVisible();

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/ redirects to /home', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/home/, { timeout: 10_000 });
  });

  test('unknown route shows 404 page, not /login', async ({ page }) => {
    await page.goto('/this-route-does-not-exist-xyz');
    await expect(page).not.toHaveURL(/\/login/);
    // web-01-F9: assert the NotFound page ACTUALLY rendered, not just that
    // the shell didn't crash. Mirror the positive assertion in 14-cross-cutting.spec.ts.
    await expect(
      page.getByText(/page not found|not found/i),
    ).toBeVisible({ timeout: 8_000 });
  });
});
