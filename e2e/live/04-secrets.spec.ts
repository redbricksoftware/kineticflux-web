import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';
import { getAccessToken, getOrgId } from './helpers/auth';

// ---------------------------------------------------------------------------
// 04-secrets.spec.ts
//
// Covers /secrets:
//   - List renders without errors
//   - Can open "Add Secret" modal
//   - Can create a secret — value is never shown back in the table
//   - Validation: empty name / value shows inline error
//   - Can delete a secret via the confirm dialog
// ---------------------------------------------------------------------------

test.describe('Secrets page', () => {
  test('renders without errors', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/secrets');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('Add Secret button opens the modal', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/secrets');
    // Let the active-org + secrets queries settle so the New-secret button is
    // reliably enabled before we click (flake source in the full-suite run).
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => undefined);
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: /new secret/i }).click();
    // The headlessui Dialog wrapper is zero-size (its children are position:fixed),
    // so getByRole('dialog').toBeVisible() is false even when the modal is open.
    // Assert on the visible modal CONTENT instead.
    await expect(page.getByLabel('Value')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByLabel('Name')).toBeVisible();

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
  });

  test('inline validation: empty name shows error', async ({ page }) => {
    await page.goto('/secrets');
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => undefined);
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /new secret/i }).click();
    await expect(page.getByLabel('Value')).toBeVisible({ timeout: 5_000 }); // modal content (see note above)

    // Submit without filling in name.
    await page.getByRole('button', { name: /^save$/i }).click();
    await expect(page.getByText(/name is required/i)).toBeVisible({ timeout: 3_000 });
  });

  // VAULT-BLOCKED: writing a secret needs the org vault unsealed for the session
  // (POST /secret-refs → 409 VAULT_LOCKED "admin must run /verify-token"). We
  // don't hold the Acme vault token, so this stays manual until a vault is
  // unsealed. See FINDINGS ENV-3. Un-fixme once a verify-token step is available.
  test.fixme('creates a secret and value is masked in the table', async ({ page }) => {
    const diag = attachDiagnostics(page);
    const secretName = `E2E_SECRET_${Date.now()}`;
    const secretValue = `super-secret-value-${Date.now()}`;

    await page.goto('/secrets');
    await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: /new secret/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    await page.getByLabel('Name').fill(secretName);
    await page.getByLabel('Value').fill(secretValue);
    await page.getByRole('button', { name: /^save$/i }).click();

    // Dialog should close.
    await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 10_000 });

    // Secret name appears in the table.
    await expect(page.getByText(secretName)).toBeVisible({ timeout: 10_000 });

    // The raw value must NOT appear anywhere in the rendered output.
    await expect(page.getByText(secretValue)).not.toBeVisible();

    // The masked placeholder (••••••••) or similar should be present.
    await expect(page.getByText('••••••••')).toBeVisible();

    // Cleanup: delete the secret via the UI.
    await page.getByRole('button', { name: new RegExp(`Delete ${secretName}`, 'i') }).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 3_000 });
    await page.getByRole('button', { name: /delete/i }).last().click();
    await expect(page.getByText(secretName)).not.toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  // VAULT-BLOCKED (same as create): seeding the secret to delete writes to the
  // sealed vault → 409 VAULT_LOCKED. See FINDINGS ENV-3.
  test.fixme('deletes a secret via confirm dialog', async ({ page }) => {
    const diag = attachDiagnostics(page);
    // Create a secret via API to ensure there is something to delete.
    const token = await getAccessToken(page);
    const orgId = await getOrgId(page);
    const secretName = `E2E_DEL_SECRET_${Date.now()}`;

    const createRes = await page.request.post(
      `/organizations/${orgId}/secret-refs`,
      {
        headers: { Authorization: `Bearer ${token}` },
        data: { name: secretName, value: 'delete-me', kind: 'GENERIC' },
      },
    );
    // 201 expected; if the endpoint path differs, test will surface it.
    if (createRes.status() !== 201) {
      // Fallback: create via UI.
      await page.goto('/secrets');
      await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });
      await page.getByRole('button', { name: /new secret/i }).click();
      await page.getByLabel('Name').fill(secretName);
      await page.getByLabel('Value').fill('delete-me');
      await page.getByRole('button', { name: /^save$/i }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 10_000 });
    } else {
      await page.goto('/secrets');
      await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 10_000 });
    }

    await expect(page.getByText(secretName)).toBeVisible({ timeout: 10_000 });

    // Click the delete icon for this secret.
    await page.getByRole('button', { name: new RegExp(`Delete ${secretName}`, 'i') }).click();

    // Confirm dialog must appear.
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible({ timeout: 3_000 });
    await expect(dialog.getByText(secretName)).toBeVisible();

    // Click the destructive confirm button.
    await dialog.getByRole('button', { name: /delete/i }).click();

    // Secret row must disappear.
    await expect(page.getByText(secretName)).not.toBeVisible({ timeout: 10_000 });

    expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });
});
