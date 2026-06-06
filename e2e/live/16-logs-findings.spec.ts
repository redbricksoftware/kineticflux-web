import { test, expect } from '@playwright/test';
import { loginAs, resolveOrgId, ROLE_ACCOUNTS } from './helpers/ga-helpers';

// ---------------------------------------------------------------------------
// 16-logs-findings.spec.ts — codifies two Logs-page findings (cases/04-runs-logs.md).
//
// ST-RBAC-1 (RUNS-19/20, P1): the per-row Cancel control on /logs is gated only
//   by run STATUS (CANCELLABLE_STATUSES = QUEUED|RUNNING), NOT by canExecute
//   (LogsPage.tsx:485). A read-only Viewer (no FLOW_EXECUTE) therefore SEES and
//   can click Cancel on a queued run, getting a server 403. This test asserts the
//   button is visible to a Viewer — a future "gate by canExecute" fix flips it.
//
// ST-UX-1 (P2): the Logs list has no pagination UI — useListRuns(orgId, 200)
//   caps at 200 and all filter/sort/search is client-side; runs beyond 200 are
//   silently invisible. This test asserts no pager control is present.
//
// Preconditions (provisioned by seed/rbac-accounts.sql): a QUEUED run on the
// Acme "happy path flow".
// ---------------------------------------------------------------------------

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Logs — permission-gating + pagination findings', () => {
  // ST-RBAC-1 FIXED: the per-row Cancel is now gated on canExecute (FLOW_EXECUTE)
  // AND run status (LogsPage.tsx). A read-only Viewer no longer sees it; an
  // Operator (FLOW_EXECUTE) still does. Both directions asserted below.
  test('ST-RBAC-1 (fixed): a Viewer (no FLOW_EXECUTE) does NOT see the per-row Cancel', async ({ page }) => {
    await loginAs(page, ROLE_ACCOUNTS.viewer);
    await page.goto('/logs');
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

    // The seeded QUEUED run is visible to the Viewer (FLOW_READ)...
    await expect(page.getByText('Queued').first(), 'Viewer can read the queued run').toBeVisible({ timeout: 15_000 });
    // ...but the per-row Cancel must be hidden (gated on FLOW_EXECUTE now).
    await expect(
      page.getByRole('button', { name: /cancel run/i }),
      'ST-RBAC-1 fixed: Cancel hidden for a Viewer (no FLOW_EXECUTE)',
    ).toHaveCount(0);
  });

  test('ST-RBAC-1 (fixed): an Operator (FLOW_EXECUTE) DOES see the per-row Cancel', async ({ page }) => {
    await loginAs(page, ROLE_ACCOUNTS.operator);
    await page.goto('/logs');
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

    await expect(page.getByText('Queued').first(), 'Operator can read the queued run').toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole('button', { name: /cancel run/i }).first(),
      'Operator (FLOW_EXECUTE) sees the per-row Cancel',
    ).toBeVisible({ timeout: 10_000 });
  });

  test('ST-UX-1: the Logs list exposes no pagination control (200-row cap)', async ({ page }) => {
    await loginAs(page, ROLE_ACCOUNTS.acmeAdmin);
    await resolveOrgId(page); // ensure an active Acme org is resolvable
    await page.goto('/logs');
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

    // Runs render (seeded), but there is no pager — confirms the silent 200 cap.
    await expect(
      page.getByRole('navigation', { name: /pagination/i }),
      'ST-UX-1: Logs has no pagination control',
    ).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^next( page)?$/i })).toHaveCount(0);
  });
});
