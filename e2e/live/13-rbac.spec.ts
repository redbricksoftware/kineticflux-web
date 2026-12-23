import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  loginAs,
  resolveOrgId,
  resolveGlobexOrgId,
  ROLE_ACCOUNTS,
} from './helpers/ga-helpers';
import { pageHeadingOf } from './helpers/pageHeadings';

// ---------------------------------------------------------------------------
// 13-rbac.spec.ts — per-role RBAC matrix (extends 11-rbac.spec.ts unauth guard).
//
// Cases: cases/13-rbac-matrix.md (RBAC-*). Source of truth for allow/deny:
// README §4 + the live route→permission map in src/app/routes.tsx:
//
//   /flows /logs /flows/:id            FLOW_READ
//   /quotes                            PRO_SERVICE_QUOTE_VIEW
//   /settings/usage                    ORGANIZATION_READ
//   /secrets                           SECRET_MANAGE
//   /settings/connectors               CONNECTOR_MANAGE
//   /settings/assist                   ASSIST_ORG_CONFIGURE
//   /settings/agents                   AGENT_READ
//   /settings/vault                    MANAGE_ORG_VAULT | VIEW_ORG_VAULT_STATUS
//   /admin/dependency-graph            ORG_DEPENDENCY_GRAPH_READ
//   /admin/* + /platform/*             PLATFORM_ADMIN
//
// Denial renders <NotAuthorizedPage> INLINE at the same URL (no /403 redirect):
//   heading "Not authorized" + "You don't have permission to view this page."
//
// Each test logs in fresh (empty storageState) so loginAs fully controls the
// session. Org ids resolved at runtime (survive DB resets).
// ---------------------------------------------------------------------------

test.use({ storageState: { cookies: [], origins: [] } });

// The NotAuthorizedPage message is unique copy (common:unauthorized.message),
// more robust than asserting on the <Heading> role.
const NOT_AUTHORIZED = /don't have permission to view this page/i;

// web-01-F10: HARD PRECONDITION — svc MUST run with NODE_ENV=test (disables
// the auth rate-limiter). Without it, the rapid per-role loginAs() sequence in
// the RBAC matrix can trigger throttling (429 → stay on /login) and either the
// allow/deny assertions reach the page before the session is established
// (false pass) or the test fails spuriously. The e2e:live:* npm scripts are
// expected to guarantee this via the local dev stack setup.
//
// Let the app's on-load /auth/refresh_token settle before the next navigation —
// goto-ing again while a refresh is in flight can reuse a just-rotated token and
// trip svc's refresh reuse-detection (whole session revoked → bounce to /login).
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => undefined);
}

/** Goto a route and assert that its own page rendered (not NotAuthorized, not bounced to login). */
async function expectAllowed(page: Page, route: string): Promise<void> {
  const heading = pageHeadingOf(route);
  await page.goto(route);
  await settle(page);
  await expect(page, `expected ${route} to be allowed (not bounced to /login)`).not.toHaveURL(/\/login/);
  await expect(
    page.getByText(NOT_AUTHORIZED),
    `expected ${route} to render (no Not-Authorized page)`,
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: heading, exact: true }),
    `expected ${route} to show its own page`,
  ).toBeVisible({ timeout: 10_000 });
}

/** Goto a route and assert the inline NotAuthorizedPage rendered. */
async function expectDenied(page: Page, route: string): Promise<void> {
  await page.goto(route);
  await settle(page);
  await expect(page, `expected ${route} to stay in place (NotAuthorized is inline, not /login)`).not.toHaveURL(/\/login/);
  await expect(
    page.getByText(NOT_AUTHORIZED),
    `expected ${route} to render the Not-Authorized page`,
  ).toBeVisible({ timeout: 10_000 });
}

// Org ids resolved once via a throwaway super-admin context (survives DB reset).
let acmeOrgId = '';
let globexOrgId = '';

test.beforeAll(async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await loginAs(page, ROLE_ACCOUNTS.superAdmin);
  acmeOrgId = await resolveOrgId(page);
  globexOrgId = await resolveGlobexOrgId(page);
  await ctx.close();
});

test.describe('RBAC — Viewer (read-only)', () => {
  test('viewer: allowed read surfaces, denied secrets/connectors/admin/platform', async ({ page }) => {
    await loginAs(page, ROLE_ACCOUNTS.viewer);

    // Allowed (Viewer = FLOW_READ, ORGANIZATION_READ, DASHBOARD_VIEW, PRO_SERVICE_QUOTE_VIEW).
    await expectAllowed(page, '/home');
    await expectAllowed(page, '/flows');
    await expectAllowed(page, '/logs');
    await expectAllowed(page, '/quotes');
    await expectAllowed(page, `/organizations/${acmeOrgId}/settings/usage`);

    // Denied — manage/admin surfaces.
    await expectDenied(page, '/secrets');
    await expectDenied(page, `/organizations/${acmeOrgId}/settings/connectors`);
    await expectDenied(page, `/organizations/${acmeOrgId}/settings/assist`);
    await expectDenied(page, `/organizations/${acmeOrgId}/settings/vault`);
    await expectDenied(page, `/organizations/${acmeOrgId}/settings/agents`);
    await expectDenied(page, `/organizations/${acmeOrgId}/admin/dependency-graph`);
    await expectDenied(page, '/admin/users');
    await expectDenied(page, '/platform');
  });

  test('viewer: Secrets/Connectors nav links are hidden (ST-RBAC-3 fixed); direct nav still denied', async ({ page }) => {
    // ST-RBAC-3 FIXED: the sidebar Secrets/Connectors links are now gated on
    // SECRET_MANAGE / CONNECTOR_MANAGE (Sidebar.tsx), so a Viewer no longer sees
    // dead links. The route guard still denies direct navigation.
    await loginAs(page, ROLE_ACCOUNTS.viewer);
    await page.goto('/home');

    // Expand the Settings section (collapsed by default); Profile is ungated.
    await page.getByRole('button', { name: /^settings$/i }).click();
    await expect(page.getByRole('link', { name: /profile/i })).toBeVisible({ timeout: 5_000 });

    // Secrets + Connectors links are gated out for a Viewer.
    await expect(page.getByRole('link', { name: /secrets/i }), 'ST-RBAC-3 fixed: Secrets link hidden for Viewer').toHaveCount(0);
    await expect(page.getByRole('link', { name: /connectors/i }), 'Connectors link hidden for Viewer').toHaveCount(0);

    // Direct navigation is still denied by the route guard.
    await page.goto('/secrets');
    await expect(page.getByText(NOT_AUTHORIZED)).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('RBAC — Operator (run, no edit)', () => {
  test('operator: agents allowed; secrets/connectors/admin denied', async ({ page }) => {
    await loginAs(page, ROLE_ACCOUNTS.operator);
    await expectAllowed(page, '/flows');
    await expectAllowed(page, '/logs');
    await expectAllowed(page, `/organizations/${acmeOrgId}/settings/agents`); // AGENT_READ
    await expectDenied(page, '/secrets');
    await expectDenied(page, `/organizations/${acmeOrgId}/settings/connectors`);
    await expectDenied(page, '/admin/users');
    await expectDenied(page, '/platform');
  });
});

test.describe('RBAC — Member (edit, no execute)', () => {
  test('member: flows + vault-status allowed; secrets/connectors/admin denied', async ({ page }) => {
    await loginAs(page, ROLE_ACCOUNTS.member);
    await expectAllowed(page, '/flows');
    await expectAllowed(page, `/organizations/${acmeOrgId}/settings/vault`); // VIEW_ORG_VAULT_STATUS
    await expectDenied(page, '/secrets'); // SECRET_MANAGE not held
    await expectDenied(page, `/organizations/${acmeOrgId}/settings/connectors`); // CONNECTOR_MANAGE not held
    await expectDenied(page, '/admin/users');
    await expectDenied(page, '/platform');
  });
});

test.describe('RBAC — Admin (org powers, no platform)', () => {
  test('admin: org manage surfaces allowed; admin/platform denied', async ({ page }) => {
    await loginAs(page, ROLE_ACCOUNTS.admin);
    await expectAllowed(page, '/secrets'); // SECRET_MANAGE
    await expectAllowed(page, `/organizations/${acmeOrgId}/settings/connectors`); // CONNECTOR_MANAGE
    await expectAllowed(page, `/organizations/${acmeOrgId}/settings/vault`); // MANAGE_ORG_VAULT
    await expectAllowed(page, `/organizations/${acmeOrgId}/settings/assist`); // ASSIST_ORG_CONFIGURE
    await expectAllowed(page, `/organizations/${acmeOrgId}/admin/dependency-graph`); // ORG_DEPENDENCY_GRAPH_READ
    await expectDenied(page, '/admin/users'); // no PLATFORM_ADMIN
    await expectDenied(page, '/platform'); // no PLATFORM_ADMIN
  });
});

test.describe('RBAC — Platform Admin (cross-org, but no org vault/depgraph)', () => {
  test('platformAdmin: admin+platform allowed; org vault/dependency-graph denied (asymmetry, ST-RBAC)', async ({ page }) => {
    await loginAs(page, ROLE_ACCOUNTS.platformAdmin);

    // PLATFORM_ADMIN holds the admin/platform trees.
    await expectAllowed(page, '/admin/users');
    await expectAllowed(page, '/platform');
    await expectAllowed(page, '/admin/organizations');

    // But NOT org-scoped vault / dependency-graph (excluded from Platform Admin
    // in the RBAC seed) — even acting in an org. README §4 asymmetry.
    await expectDenied(page, `/organizations/${acmeOrgId}/settings/vault`);
    await expectDenied(page, `/organizations/${acmeOrgId}/admin/dependency-graph`);
  });
});

test.describe('RBAC — Super Admin (reaches everything)', () => {
  test('superAdmin: admin, platform, and org surfaces all allowed', async ({ page }) => {
    await loginAs(page, ROLE_ACCOUNTS.superAdmin);
    await expectAllowed(page, '/admin/users');
    await expectAllowed(page, '/platform');
    await expectAllowed(page, '/secrets');
    await expectAllowed(page, `/organizations/${acmeOrgId}/settings/connectors`);
  });
});

test.describe('RBAC — cross-org isolation', () => {
  test('acme admin denied a Globex org settings route (P0 isolation)', async ({ page }) => {
    // brycedeneen@gmail.com is Admin in Acme only. Its CONNECTOR_MANAGE is
    // org-scoped to Acme, so the same route under the Globex org id is denied.
    await loginAs(page, ROLE_ACCOUNTS.acmeAdmin);
    await expectAllowed(page, `/organizations/${acmeOrgId}/settings/connectors`);
    await expectDenied(page, `/organizations/${globexOrgId}/settings/connectors`);
  });
});
