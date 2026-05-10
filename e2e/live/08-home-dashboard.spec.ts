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

    // TimeRangeSelector is a segmented radiogroup of buttons (Last 1h / 24h /
    // 7d / 30d), NOT a <select>. The first radio is selected by default.
    const rangegroup = page.getByRole('radiogroup', { name: /time range/i });
    await expect(rangegroup).toBeVisible({ timeout: 5_000 });
    const radios = rangegroup.getByRole('radio');
    const initialChecked = await radios.evaluateAll((els) =>
      (els as HTMLElement[]).findIndex((e) => e.getAttribute('aria-checked') === 'true'),
    );
    // Pick a different radio than the currently checked one.
    const targetIdx = initialChecked === 0 ? 1 : 0;
    await radios.nth(targetIdx).click();
    await expect(radios.nth(targetIdx)).toHaveAttribute('aria-checked', 'true');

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
