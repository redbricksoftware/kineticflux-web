import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';
import { getCachedAccessToken, getOrgId } from './helpers/auth';

// ---------------------------------------------------------------------------
// 02-flows-list.spec.ts
//
// Covers /flows:
//   - List page renders with no errors
//   - Can create a new flow (POST /organizations/:orgId/flows)
//   - Clicking a flow row navigates to the canvas (/flows/:id)
//   - Search input filters the list
//
// Note: FlowRow does not have a delete button — delete is API-only in the
// current UI. The enable/disable toggle is in the row's kebab menu.
// ---------------------------------------------------------------------------

test.describe('Flows list page', () => {
  test('renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/flows');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();

    // Wait for any loading states to resolve.
    await page.waitForTimeout(2000);

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('shows + New Flow button for an editor', async ({ page }) => {
    await page.goto('/flows');
    // Wait for page content to mount.
    await page.waitForTimeout(2000);
    // The page button reads "+ New Flow"; the sidebar button reads "New Flow".
    await expect(page.getByRole('button', { name: '+ New flow', exact: true })).toBeVisible({ timeout: 10_000 });
  });

  test('creates a flow via API and list reflects it', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const token = await getCachedAccessToken(page);
    const orgId = await getOrgId(page);

    const flowName = `E2E Test Flow ${Date.now()}`;
    const createRes = await page.request.post(
      `/organizations/${orgId}/flows`,
      {
        headers: { Authorization: `Bearer ${token}` },
        data: { name: flowName, description: '' },
      },
    );
    expect(createRes.status(), `Create flow returned ${createRes.status()}`).toBe(201);
    const flow = await createRes.json() as { flowId: string };

    try {
      await page.goto('/flows');
      await page.waitForTimeout(2000);
      // Sidebar nav AND the flow row both render the name; scope to the row.
      await expect(page.locator(`[data-testid="flow-row-${flow.flowId}"]`)).toBeVisible({ timeout: 10_000 });

      expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
      expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
    } finally {
      await page.request.delete(
        `/organizations/${orgId}/flows/${flow.flowId}`,
        { headers: { Authorization: `Bearer ${token}` } },
      ).catch(() => undefined);
    }
  });

  test('clicking a flow row navigates to the canvas', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const token = await getCachedAccessToken(page);
    const orgId = await getOrgId(page);

    const flowName = `E2E Nav Flow ${Date.now()}`;
    const createRes = await page.request.post(
      `/organizations/${orgId}/flows`,
      {
        headers: { Authorization: `Bearer ${token}` },
        data: { name: flowName, description: '' },
      },
    );
    expect(createRes.status()).toBe(201);
    const flow = await createRes.json() as { flowId: string };

    try {
      await page.goto('/flows');
      await page.waitForTimeout(2000);
      // Click the row (sidebar nav also has a same-named link; scope to row).
      await page.locator(`[data-testid="flow-row-${flow.flowId}"]`).click();
      await expect(page).toHaveURL(new RegExp(`/flows/${flow.flowId}`), { timeout: 10_000 });

      expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
      expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
    } finally {
      await page.request.delete(
        `/organizations/${orgId}/flows/${flow.flowId}`,
        { headers: { Authorization: `Bearer ${token}` } },
      ).catch(() => undefined);
    }
  });

  test('search input filters the list', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/flows');
    await page.waitForTimeout(2000);

    // The search input has aria-label="Search flows".
    const searchInput = page.getByLabel(/search flows/i);
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill('zzz_nonexistent_xyz');

    // Either shows no results text or the list is empty.
    await expect(
      page.getByText(/no flows/i),
    ).toBeVisible({ timeout: 5_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('kebab menu on flow row shows disable/enable option', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const token = await getCachedAccessToken(page);
    const orgId = await getOrgId(page);

    const flowName = `E2E Menu Flow ${Date.now()}`;
    const createRes = await page.request.post(
      `/organizations/${orgId}/flows`,
      {
        headers: { Authorization: `Bearer ${token}` },
        data: { name: flowName, description: '' },
      },
    );
    expect(createRes.status()).toBe(201);
    const flow = await createRes.json() as { flowId: string };

    try {
      await page.goto('/flows');
      await page.waitForTimeout(2000);
      // Sidebar + row both render the name; the row testid is unique.
      const row = page.locator(`[data-testid="flow-row-${flow.flowId}"]`);
      await expect(row).toBeVisible({ timeout: 10_000 });

      // The flow row has a kebab menu button with aria-label="menu".
      await row.getByRole('button', { name: /menu/i }).click();

      // Menu should show Disable / Enable and Edit info.
      await expect(page.getByRole('menuitem', { name: /disable|enable/i })).toBeVisible({ timeout: 3_000 });

      expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
      expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
    } finally {
      await page.request.delete(
        `/organizations/${orgId}/flows/${flow.flowId}`,
        { headers: { Authorization: `Bearer ${token}` } },
      ).catch(() => undefined);
    }
  });
});
