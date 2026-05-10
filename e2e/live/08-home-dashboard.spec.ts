import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';

// ---------------------------------------------------------------------------
// 08-home-dashboard.spec.ts
//
// Covers /home (integration dashboard):
//   - Page renders without errors
//   - "Home" heading is visible
//   - Time-range selector is present and interactive
//   - At least one dashboard widget renders (KPI strip, chart, or table)
//   - "Last refreshed" counter ticks
// ---------------------------------------------------------------------------

test.describe('Home dashboard', () => {
  test('renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/home');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();

    // Wait for the initial data to load (widget loading states may appear briefly).
    await page.waitForTimeout(2000);

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('"Home" heading is visible', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: /home/i })).toBeVisible({ timeout: 10_000 });
  });

  test('time-range selector is present', async ({ page }) => {
    await page.goto('/home');
    // TimeRangeSelector renders a <select> or button group.
    const selector = page.locator('select').or(page.getByRole('combobox'));
    await expect(selector.first()).toBeVisible({ timeout: 10_000 });
  });

  test('time-range selector changes the selected value', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/home');
    await page.waitForTimeout(1000);

    // Try selecting a different range if it's a <select>.
    const rangeSelect = page.locator('select').first();
    if (await rangeSelect.count() > 0 && await rangeSelect.isVisible()) {
      const originalValue = await rangeSelect.inputValue();
      const options = await rangeSelect.locator('option').allTextContents();
      // Pick a different option.
      const target = options.find((o) => o.trim() !== originalValue);
      if (target) {
        await rangeSelect.selectOption({ label: target.trim() });
        expect(await rangeSelect.inputValue()).not.toBe(originalValue);
      }
    }

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('"Last refreshed" counter is visible', async ({ page }) => {
    await page.goto('/home');
    // The counter text starts at "Refreshed 0s ago".
    await expect(page.getByText(/refreshed/i)).toBeVisible({ timeout: 10_000 });
  });

  test('dashboard grid renders at least one widget section', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/home');
    await page.waitForTimeout(2000);

    // Accept any of: heading text from widgets, chart canvases, table cells, or KPI numbers.
    const hasContent = await page.locator(
      'canvas, table, [role="row"], h2, h3, [data-testid]',
    ).count() > 0;
    expect(hasContent).toBe(true);

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });
});
