import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';

// ---------------------------------------------------------------------------
// 06-schedules.spec.ts
//
// Covers /schedules:
//   - Page renders without errors
//   - "Coming soon" placeholder is visible (current stub implementation)
// ---------------------------------------------------------------------------

test.describe('Schedules page', () => {
  test('renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/schedules');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();

    // The current implementation is a stub.
    await expect(page.getByRole('heading', { name: /schedules/i })).toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('shows coming-soon placeholder text', async ({ page }) => {
    await page.goto('/schedules');
    await expect(page.getByText(/coming soon/i)).toBeVisible({ timeout: 10_000 });
  });
});
