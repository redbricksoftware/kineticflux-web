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

test.describe('PLAT — run-detail route + org links (ST-ROUTE-1 FIXED)', () => {
  test('ST-ROUTE-1 (fixed): /platform/runs/:flowRunId is registered → run-detail page', async ({ page }) => {
    // FIXED: /platform/runs/:flowRunId now renders the PlatformRunDetailPage
    // (svc GET /platform/runs/:flowRunId, cross-org). A bogus run id hits the
    // page's OWN "Run not found" empty state — proving the route is registered
    // and the page renders, NOT the global `*` "Page not found". (Real-run
    // rendering with cross-org data is covered by the run-detail integration
    // check.) The 3 queue-health run links now resolve here.
    await page.goto('/platform/runs/00000000-0000-4000-8000-000000000000');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(
      page.getByText(/page not found/i),
      'ST-ROUTE-1 fixed: route is registered, so the global NotFound must NOT show',
    ).toHaveCount(0);
    await expect(
      page.getByText(/run not found/i),
      'ST-ROUTE-1 fixed: the run-detail page renders its own empty state',
    ).toBeVisible({ timeout: 10_000 });
  });

  test('ST-ROUTE-1 (fixed): /platform/organizations/:id stays unregistered (links moved to /admin)', async ({ page }) => {
    // The dead ORG links were re-targeted to the existing /admin/organizations/:orgId
    // (OrganizationDetailPage) rather than registering a /platform/* twin. So
    // /platform/organizations/:id remains intentionally absent → global NotFound,
    // and nothing links there anymore.
    const orgId = await getOrgId(page);
    await page.goto(`/platform/organizations/${orgId}`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(
      page.getByText(/page not found/i),
      'ST-ROUTE-1: /platform/organizations/:id intentionally not registered (links moved to /admin)',
    ).toBeVisible({ timeout: 10_000 });
  });
});
