import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';

// ---------------------------------------------------------------------------
// 15-auth.spec.ts — AUTH-* (cases/00-auth.md) beyond the existing smoke +
// unauthenticated-guard coverage (00-smoke.spec.ts, 11-rbac.spec.ts).
//
// Covers the authenticated session lifecycle: logout via the user menu clears
// the session, and a reload keeps the user logged in (refresh_token rehydrate).
// Forgot/reset-password (email/token entry) stay manual-only.
// ---------------------------------------------------------------------------

test.describe('Auth — session lifecycle', () => {
  test('AUTH: logout via user menu returns to /login and clears the session', async ({ page }) => {
    await page.goto('/home');
    await expect(page).not.toHaveURL(/\/login/);

    // Open the user menu (Topbar) and log out.
    await page.getByRole('button', { name: /user menu/i }).click();
    await page.getByRole('menuitem', { name: /log out/i }).click();

    await expect(page, 'logout lands on /login').toHaveURL(/\/login/, { timeout: 10_000 });

    // Session is gone: a protected route now bounces back to /login.
    await page.goto('/home');
    await expect(page, 'protected route requires re-auth after logout').toHaveURL(/\/login/, { timeout: 10_000 });
  });

  test('AUTH: authenticated session survives a full reload (refresh_token rehydrate)', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/home');
    await expect(page).not.toHaveURL(/\/login/);

    await page.reload();
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

    // Still authenticated — not bounced to /login after the reload-triggered refresh.
    await expect(page, 'reload keeps the user authenticated').not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toBeVisible();
    expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('AUTH: refresh_token endpoint returns a fresh access token', async ({ page }) => {
    const res = await page.request.post('/auth/refresh_token');
    expect(res.ok(), `refresh_token HTTP ${res.status()}`).toBe(true);
    const body = (await res.json()) as { accessToken?: string };
    expect(body.accessToken, 'refresh_token returns an accessToken').toBeTruthy();
  });
});
