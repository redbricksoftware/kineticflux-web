import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';
import { getOrgId } from './helpers/auth';

// ---------------------------------------------------------------------------
// 09-settings.spec.ts
//
// Covers all settings sub-routes:
//   /settings/profile
//   /organizations/:orgId/settings/assist
//   /organizations/:orgId/settings/usage
//   /organizations/:orgId/settings/connectors  (also tested in 05-connectors)
// ---------------------------------------------------------------------------

test.describe('Settings pages', () => {
  test('/settings/profile renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/settings/profile');
    await expect(page).not.toHaveURL(/\/login/);

    await expect(page.getByRole('heading', { level: 1, name: /profile/i })).toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/settings/profile shows email field pre-filled', async ({ page }) => {
    await page.goto('/settings/profile');
    await expect(page.getByLabel(/email/i)).toBeVisible({ timeout: 10_000 });
    // Email should be populated (not empty).
    const emailVal = await page.getByLabel(/email/i).inputValue();
    expect(emailVal.length).toBeGreaterThan(0);
  });

  test('/settings/profile shows Name and Password sections', async ({ page }) => {
    await page.goto('/settings/profile');
    await expect(page.getByLabel(/^name$/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByLabel(/current password/i)).toBeVisible({ timeout: 10_000 });
  });

  test('/settings/profile Save changes button is present', async ({ page }) => {
    await page.goto('/settings/profile');
    await expect(page.getByRole('button', { name: /save changes/i })).toBeVisible({ timeout: 10_000 });
  });

  test('/organizations/:orgId/settings/assist renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const orgId = await getOrgId(page);

    await page.goto(`/organizations/${orgId}/settings/assist`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();

    // Wait for the loading state.
    await expect(page.getByText('Loading...')).not.toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/organizations/:orgId/settings/assist shows Assist heading', async ({ page }) => {
    const orgId = await getOrgId(page);
    await page.goto(`/organizations/${orgId}/settings/assist`);
    await expect(page.getByText('Loading...')).not.toBeVisible({ timeout: 10_000 });

    await expect(page.getByRole('heading', { level: 1, name: /assist/i })).toBeVisible({ timeout: 10_000 });
  });

  test('/organizations/:orgId/settings/usage renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const orgId = await getOrgId(page);

    await page.goto(`/organizations/${orgId}/settings/usage`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();

    // Token-svc-ui components take time to load.
    await page.waitForTimeout(3000);

    // NOTE: the embedded token-svc-ui makes its own 4xx probes (see FINDINGS
    // ADMIN-EMBED-1) — those are console noise from a separate package, so we
    // assert only on the meaningful signal (no 5xx from the page itself).
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/organizations/:orgId/settings/connectors renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const orgId = await getOrgId(page);

    await page.goto(`/organizations/${orgId}/settings/connectors`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('password change form shows validation when passwords do not match', async ({ page }) => {
    await page.goto('/settings/profile');
    await expect(page.getByLabel(/current password/i)).toBeVisible({ timeout: 10_000 });

    await page.getByLabel(/current password/i).fill('OldPass1!');
    await page.getByLabel(/^new password$/i).fill('NewPass1!');
    await page.getByLabel(/confirm new password/i).fill('DifferentPass2@');

    await page.getByRole('button', { name: /change password/i }).click();

    await expect(page.getByRole('alert')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText(/passwords.*match/i)).toBeVisible({ timeout: 3_000 });
  });
});
