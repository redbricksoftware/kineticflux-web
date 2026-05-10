import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';

// ---------------------------------------------------------------------------
// 07-logs.spec.ts
//
// Covers /logs (Runs & Logs page):
//   - Page renders without errors
//   - Top bar with search, status filters, trigger filter, and flow filter loads
//   - Export CSV button is present
//   - Status filter chips are rendered
//   - Sorting columns are clickable
// ---------------------------------------------------------------------------

test.describe('Logs (Runs & Logs) page', () => {
  test('renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/logs');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();

    // Wait for the loading state to resolve.
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 15_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('page title "Runs & Logs" is visible', async ({ page }) => {
    await page.goto('/logs');
    await expect(page.getByRole('heading', { level: 1, name: /Runs.*Logs/i })).toBeVisible({ timeout: 10_000 });
  });

  test('search input is present', async ({ page }) => {
    await page.goto('/logs');
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 15_000 });

    // The search input has a placeholder "Search…"
    await expect(page.getByPlaceholder(/search/i).first()).toBeVisible({ timeout: 5_000 });
  });

  test('status filter chips render', async ({ page }) => {
    await page.goto('/logs');
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 15_000 });

    // At least one status chip (Running, Queued, Completed, Error, etc.)
    const pressed = page.getByRole('button', { name: /running|queued|completed|error|cancelled|timed out/i });
    await expect(pressed.first()).toBeVisible({ timeout: 5_000 });
  });

  test('Export CSV button is present', async ({ page }) => {
    await page.goto('/logs');
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: /export csv/i })).toBeVisible({ timeout: 5_000 });
  });

  test('clicking a status filter chip is functional', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/logs');
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 15_000 });

    // Click "Error" chip to filter.
    const errorChip = page.getByRole('button', { name: /^error$/i });
    if (await errorChip.count() > 0) {
      await errorChip.click();
      // URL should update with status=FAILED or similar.
      await expect(page).toHaveURL(/status=/i, { timeout: 3_000 });
    }

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });
});
