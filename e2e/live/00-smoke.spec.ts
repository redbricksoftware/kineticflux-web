import { test, expect } from './helpers/test-fixture';

// Smoke tests — fail fast if the harness or the live stack is broken before
// the rest of the suite runs.

test.describe('@smoke live stack health', () => {
  test('home page renders for an authenticated super-admin', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    const networkErrors: string[] = [];
    page.on('response', (resp) => {
      if (resp.status() >= 500) networkErrors.push(`${resp.status()} ${resp.url()}`);
    });

    await page.goto('/home');
    await expect(page).toHaveURL(/\/home/);
    // Should not bounce to /login because storageState carried the cookie.
    await expect(page).not.toHaveURL(/\/login/);

    // Best-effort: app shell should render something.
    await expect(page.locator('body')).toBeVisible();

    // Capture diagnostics — fail loudly so audit catches them.
    expect(consoleErrors, `console errors:\n${consoleErrors.join('\n')}`).toHaveLength(0);
    expect(networkErrors, `5xx responses:\n${networkErrors.join('\n')}`).toHaveLength(0);
  });

  test('svc accepts the saved cookie via page.request', async ({ page }) => {
    // page.request shares cookies with the browser context (the top-level
    // `request` fixture does not). If THIS fails, the storageState file is
    // missing the kf_refresh cookie and downstream tests will silently 401.
    const res = await page.request.post('/auth/refresh_token');
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body).toHaveProperty('accessToken');
  });
});
