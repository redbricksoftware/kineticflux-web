import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';
import { getAccessToken, getOrgId } from './helpers/auth';

// ---------------------------------------------------------------------------
// 10-admin.spec.ts
//
// Covers all /admin/* routes for a SUPER_ADMIN user:
//   /admin/users
//   /admin/users/:userId
//   /admin/organizations
//   /admin/organizations/:orgId
//   /admin/component-ai-metadata
//   /admin/templates
//   /admin/templates/:templateId/edit   (needs real templateId — skipped if none exist)
//   /admin/assist-config
//   /admin/token-svc
// ---------------------------------------------------------------------------

test.describe('Admin pages (SUPER_ADMIN)', () => {
  // ── Users ──────────────────────────────────────────────────────────────────

  test('/admin/users renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/admin/users');
    await expect(page).not.toHaveURL(/\/login/);

    await expect(page.getByRole('heading', { level: 1, name: /users/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/loading/i).first()).not.toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/admin/users shows search input and table', async ({ page }) => {
    await page.goto('/admin/users');
    await expect(page.getByText(/loading/i)).not.toBeVisible({ timeout: 10_000 });

    await expect(page.getByLabel(/search users/i)).toBeVisible({ timeout: 5_000 });
    await expect(page.getByLabel(/status filter/i)).toBeVisible();
  });

  test('/admin/users Add user button opens modal', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/admin/users');
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => undefined);
    await expect(page.getByText(/loading/i)).not.toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: /add user/i }).click();
    // headlessui Dialog wrapper is zero-size — assert on visible modal content.
    await expect(page.getByRole('dialog').locator('input').first()).toBeVisible({ timeout: 8_000 });

    await page.keyboard.press('Escape');

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
  });

  test('/admin/users/:userId renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const token = await getAccessToken(page);

    // Fetch a real userId from the API.
    const res = await page.request.get('/admin/users?pageSize=1', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status() !== 200) {
      // If the endpoint isn't available, skip with a clear message.
      test.info().annotations.push({ type: 'skip', description: 'Could not list users' });
      return;
    }
    const body = await res.json() as { items?: Array<{ userId: string }> };
    const userId = body.items?.[0]?.userId;
    if (!userId) {
      test.info().annotations.push({ type: 'skip', description: 'No users to inspect' });
      return;
    }

    await page.goto(`/admin/users/${userId}`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  // ── Organizations ──────────────────────────────────────────────────────────

  test('/admin/organizations renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/admin/organizations');
    await expect(page).not.toHaveURL(/\/login/);

    await expect(page.getByRole('heading', { level: 1, name: /organizations/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/loading/i).first()).not.toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/admin/organizations/:orgId renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const orgId = await getOrgId(page);

    await page.goto(`/admin/organizations/${orgId}`);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();

    // Wait for any loading spinners.
    await page.waitForTimeout(2000);

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  // ── Component AI Metadata ──────────────────────────────────────────────────

  test('/admin/component-ai-metadata renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/admin/component-ai-metadata');
    await expect(page).not.toHaveURL(/\/login/);

    await expect(page.getByText(/component ai metadata/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/loading/i)).not.toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/admin/component-ai-metadata filter input is present', async ({ page }) => {
    await page.goto('/admin/component-ai-metadata');
    await expect(page.getByText(/loading/i)).not.toBeVisible({ timeout: 10_000 });
    await expect(page.getByPlaceholder(/filter by name/i)).toBeVisible({ timeout: 5_000 });
  });

  // ── Templates ──────────────────────────────────────────────────────────────

  test('/admin/templates renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/admin/templates');
    await expect(page).not.toHaveURL(/\/login/);

    await expect(page.getByRole('heading', { level: 1, name: /templates/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/loading templates/i)).not.toBeVisible({ timeout: 15_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/admin/templates has scope filter buttons', async ({ page }) => {
    await page.goto('/admin/templates');
    await expect(page.getByText(/loading templates/i)).not.toBeVisible({ timeout: 15_000 });

    // Scope filter group: ALL / PLATFORM / ORG. Scope to the group + exact case
    // so the chips don't collide with the sidebar "Platform" section button.
    const scope = page.getByRole('group', { name: /scope filter/i });
    await expect(scope.getByRole('button', { name: 'ALL', exact: true })).toBeVisible({ timeout: 5_000 });
    await expect(scope.getByRole('button', { name: 'PLATFORM', exact: true })).toBeVisible();
    await expect(scope.getByRole('button', { name: 'ORG', exact: true })).toBeVisible();
  });

  test('/admin/templates/:templateId/edit — navigates to editor if templates exist', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/admin/templates');
    await expect(page.getByText(/loading templates/i)).not.toBeVisible({ timeout: 15_000 });

    // If there's an "Edit canvas" link, click the first one.
    const editLinks = page.getByRole('link', { name: /edit.*canvas/i });
    const count = await editLinks.count();
    if (count > 0) {
      await editLinks.first().click();
      await expect(page).toHaveURL(/\/admin\/templates\/.+\/edit/, { timeout: 10_000 });
      await expect(page.locator('body')).toBeVisible();

      expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
      expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
    } else {
      // No templates yet — this is a valid state.
      test.info().annotations.push({ type: 'note', description: 'No templates found; editor test skipped' });
    }
  });

  // ── Assist Config ──────────────────────────────────────────────────────────

  test('/admin/assist-config renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/admin/assist-config');
    await expect(page).not.toHaveURL(/\/login/);

    await expect(page.getByText(/assist configuration/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/loading/i)).not.toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('/admin/assist-config Provider select is visible', async ({ page }) => {
    await page.goto('/admin/assist-config');
    await expect(page.getByText(/loading/i)).not.toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-testid="provider-select"]')).toBeVisible({ timeout: 5_000 });
  });

  test('/admin/assist-config Save button is disabled when not dirty', async ({ page }) => {
    await page.goto('/admin/assist-config');
    await expect(page.getByText(/loading/i)).not.toBeVisible({ timeout: 10_000 });

    const saveBtn = page.getByRole('button', { name: /^save$/i });
    await expect(saveBtn).toBeVisible({ timeout: 5_000 });
    await expect(saveBtn).toBeDisabled();
  });

  // ── Token Svc ──────────────────────────────────────────────────────────────

  test('/admin/token-svc renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/admin/token-svc');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();

    // Token-svc-ui AdminConsole takes a moment to mount.
    await page.waitForTimeout(3000);

    // NOTE: the embedded token-svc-ui AdminConsole makes its own 4xx probes
    // (FINDINGS ADMIN-EMBED-1) — console noise from a separate package. Assert
    // only on the meaningful signal (no 5xx from the page itself).
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });
});
