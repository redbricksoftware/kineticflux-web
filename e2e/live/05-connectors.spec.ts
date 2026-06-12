import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';
import { getOrgId } from './helpers/auth';

// ---------------------------------------------------------------------------
// 05-connectors.spec.ts
//
// Covers /organizations/:orgId/settings/connectors:
//   - Page renders without errors
//   - "Add Connector" button is visible for a user with CONNECTOR_MANAGE
//   - Clicking "Add Connector" opens the install dialog
//   - The vendor catalog loads (list of available vendor types in the dialog)
// ---------------------------------------------------------------------------

test.describe('Connectors page', () => {
  test('renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const orgId = await getOrgId(page);

    await page.goto(`/organizations/${orgId}/settings/connectors`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('Add Connector button is visible', async ({ page }) => {
    const orgId = await getOrgId(page);
    await page.goto(`/organizations/${orgId}/settings/connectors`);
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });

    await expect(page.getByRole('button', { name: /add connector/i }).first()).toBeVisible({ timeout: 10_000 });
  });

  test('opening Add Connector dialog shows vendor catalog', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const orgId = await getOrgId(page);

    await page.goto(`/organizations/${orgId}/settings/connectors`);
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => undefined);
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: /add connector/i }).first().click();

    const dialog = page.getByRole('dialog');
    // headlessui Dialog wrapper is zero-size — assert on visible modal content.
    await expect(dialog.locator('select, input, [role="option"], button').first()).toBeVisible({ timeout: 8_000 });

    // The dialog contains a vendor/type selector populated from the catalog.
    // Accept either a <select> with options or a list of vendor chips.
    const vendorSelect = dialog.locator('select');
    const hasSelect = await vendorSelect.count() > 0;
    if (hasSelect) {
      // At least one option besides the placeholder.
      const optionCount = await vendorSelect.locator('option').count();
      expect(optionCount).toBeGreaterThan(1);
    } else {
      // Catalog renders as cards/chips — assert at least one interactive element
      // is visible (web-01-F4: a Locator is always truthy; use toBeVisible()).
      await expect(
        dialog.locator('[role="option"], button, label').first(),
      ).toBeVisible({ timeout: 5_000 });
    }

    // Close dialog.
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible({ timeout: 3_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('empty state renders when no connectors configured', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const orgId = await getOrgId(page);

    await page.goto(`/organizations/${orgId}/settings/connectors`);
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });

    // Either shows connector rows or the empty-state message.
    const hasRows = await page.locator('table tbody tr').count() > 0;
    if (!hasRows) {
      await expect(
        page.getByText(/no connectors configured/i),
      ).toBeVisible({ timeout: 5_000 });
    } else {
      await expect(page.locator('table')).toBeVisible();
    }

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });
});
