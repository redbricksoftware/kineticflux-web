import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';

// ---------------------------------------------------------------------------
// 14-cross-cutting.spec.ts — XC-* (cases/14-cross-cutting.md).
//
// Theme (.dark on <html>, persistence), i18n locale switch, and the error/route
// pages (/403, unknown → NotFound). Visual legibility, axe, and responsive
// eyeballing remain manual-only (noted in the case file).
//
// Default account = super-admin fixture (Topbar controls render on every
// authenticated page).
// ---------------------------------------------------------------------------

test.describe('XC — theme', () => {
  test('XC-01: selecting Dark adds .dark to <html>', async ({ page }) => {
    await page.goto('/home');
    // Theme toggle is a radiogroup in the Topbar; pick the Dark radio.
    await page.getByRole('radio', { name: /^dark$/i }).click();
    await expect(page.locator('html')).toHaveClass(/dark/, { timeout: 5_000 });
  });

  test('XC-02: theme preference persists across reload', async ({ page }) => {
    await page.goto('/home');
    await page.getByRole('radio', { name: /^dark$/i }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    await page.reload();
    await expect(page.locator('html'), 'dark theme survives reload').toHaveClass(/dark/, { timeout: 5_000 });
    const stored = await page.evaluate(() => localStorage.getItem('kf-theme'));
    expect(stored, 'kf-theme localStorage holds the dark pref').toContain('dark');

    // Reset to light so we don't leak dark state into later tests' screenshots.
    await page.getByRole('radio', { name: /^light$/i }).click();
  });
});

test.describe('XC — locale', () => {
  test('XC-05: language select switches locale and persists to kf_locale', async ({ page }) => {
    await page.goto('/home');

    // Sidebar nav shows the localized "Home" label.
    await expect(page.getByRole('link', { name: /^home$/i })).toBeVisible({ timeout: 10_000 });

    // Switch to Spanish via the compact Topbar select.
    await page.getByLabel(/^language$/i).selectOption('es');
    await expect(page.getByRole('link', { name: /inicio/i }), 'nav "Home" → "Inicio" (es)').toBeVisible({ timeout: 10_000 });

    // Switch to French.
    await page.getByLabel(/^idioma$/i).or(page.getByLabel(/^language$/i)).selectOption('fr');
    await expect(page.getByRole('link', { name: /accueil/i }), 'nav "Home" → "Accueil" (fr)').toBeVisible({ timeout: 10_000 });

    const locale = await page.evaluate(() => localStorage.getItem('kf_locale'));
    expect(locale, 'kf_locale persisted').toBe('fr');

    // Reset to English for later tests.
    await page.getByLabel(/^langue$/i).or(page.getByLabel(/^language$/i)).selectOption('en');
  });
});

test.describe('XC — error & route pages', () => {
  test('XC-12: /403 renders the Not-Authorized page', async ({ page }) => {
    await page.goto('/403');
    await expect(page.getByText(/don't have permission to view this page/i)).toBeVisible({ timeout: 10_000 });
  });

  test('XC-11: unknown route renders the Not-Found page', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/this-route-does-not-exist-zzz');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/page not found/i)).toBeVisible({ timeout: 10_000 });
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });
});
