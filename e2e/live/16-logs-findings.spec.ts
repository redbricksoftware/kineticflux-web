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
  test('ST-RBAC-1: a Viewer (no FLOW_EXECUTE) sees the per-row Cancel on a queued run', async ({ page }) => {
    await loginAs(page, ROLE_ACCOUNTS.viewer);
    await page.goto('/logs');
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

    // The seeded QUEUED run renders a Cancel control (aria-label "Cancel run").
    // Its presence for a Viewer is the bug: it should require FLOW_EXECUTE.
    await expect(
      page.getByRole('button', { name: /cancel run/i }).first(),
      'ST-RBAC-1: Cancel is visible to a Viewer (gated by status, not canExecute)',
    ).toBeVisible({ timeout: 15_000 });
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
