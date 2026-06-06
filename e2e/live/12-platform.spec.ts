import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';
import { getOrgId } from './helpers/auth';

// ---------------------------------------------------------------------------
// 12-platform.spec.ts — PLAT-* (cases/12-platform.md).
//
// Super-admin smoke over the /platform/* tree (registered routes render without
// a 5xx or a bounce to /login), plus confirmation of FINDING ST-ROUTE-1: the
// platform tables LINK to /platform/runs/:flowRunId and /platform/organizations/:orgId
// but neither route is registered in routes.tsx → they fall through to the
// NotFound page (dead links).
//
// Default account = super-admin fixture (holds PLATFORM_ADMIN). SSE live tail,
// fault injection, and impersonation reason-entry stay manual-only.
// ---------------------------------------------------------------------------

// Registered platform routes (src/app/routes.tsx). Each should render for a
// super-admin without a 5xx or a redirect to /login.
const PLATFORM_ROUTES = [
  '/platform',
  '/platform/flows',
  '/platform/drift',
  '/platform/runs/failed',
  '/platform/audit',
  '/platform/health',
  '/platform/queue-health',
  '/platform/webhook-deliverability',
  '/platform/connector-vendor-health',
  '/platform/cost-usage',
  '/platform/logs',
  '/platform/impersonate/history',
  '/platform/deleted-flows',
];

test.describe('PLAT — registered routes render for super-admin', () => {
  for (const route of PLATFORM_ROUTES) {
    test(`${route} renders without 5xx or auth bounce`, async ({ page }) => {
      const diag = attachDiagnostics(page);
      await page.goto(route);
      await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

      await expect(page, `${route} bounced to /login`).not.toHaveURL(/\/login/);
      await expect(
        page.getByText(/don't have permission to view this page/i),
        `${route} should not be Not-Authorized for super-admin`,
      ).toHaveCount(0);
      await expect(page.locator('body')).toBeVisible();

      expect(diag.networkErrors, `5xx on ${route}:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
    });
  }
});

test.describe('PLAT — dead linked routes (FINDING ST-ROUTE-1)', () => {
  test('ST-ROUTE-1: /platform/runs/:id is unregistered → NotFound', async ({ page }) => {
    // Platform failed-runs / audit / cost rows link here, but routes.tsx has no
    // such route → falls through to `*` NotFound. Confirms the dead link.
    await page.goto('/platform/runs/019e73cd-2597-747f-b79a-85e297c1d81b');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(
      page.getByText(/page not found/i),
      'ST-ROUTE-1: /platform/runs/:id should be a dead link (NotFound)',
    ).toBeVisible({ timeout: 10_000 });
  });

  test('ST-ROUTE-1: /platform/organizations/:id is unregistered → NotFound', async ({ page }) => {
    const orgId = await getOrgId(page);
    await page.goto(`/platform/organizations/${orgId}`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(
      page.getByText(/page not found/i),
      'ST-ROUTE-1: /platform/organizations/:id should be a dead link (NotFound)',
    ).toBeVisible({ timeout: 10_000 });
  });
});
