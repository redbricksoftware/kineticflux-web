import { test, expect } from '@playwright/test';

test('platform admin walks the AdminConsole happy path', async ({ page }) => {
  // Auth: log in as the mock PLATFORM_ADMIN user. The MSW auth handlers in
  // web/src/mocks/handlers/auth.ts accept fixture user `platform@redbrick.com`
  // with password `password` and grant a session with PLATFORM_ADMIN
  // permission (see web/src/mocks/fixtures/memberships.ts).
  await page.goto('/login?redirect=%2Fadmin%2Ftoken-svc');
  await page.getByLabel(/email or username/i).fill('platform@redbrick.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/admin\/token-svc/);

  // 1. orgs list — Acme renders from the MSW stub.
  await expect(page.getByText(/Acme/)).toBeVisible();

  // 2. open org — sub-tabs are NavLinks (role=link), not tabs.
  await page.getByRole('link', { name: /Acme/ }).click();
  await expect(page).toHaveURL(/\/admin\/token-svc\/orgs\/tok_org_1/);

  // 3. issue key — navigate to Keys sub-tab, type a label, submit.
  await page.getByRole('link', { name: /^Keys$/ }).click();
  await page.getByPlaceholder(/key label/i).fill('demo');
  await page.getByRole('button', { name: /issue key/i }).click();
  // The freshly issued plaintext is shown exactly once (web-02-F4: show-once secrecy).
  await expect(page.getByText('tok_live_DEMO_PLAINTEXT')).toBeVisible();

  // web-02-F4: assert show-once invariant — navigate away (to Billing) and back;
  // the plaintext must no longer be visible (the UI only surfaces it in the
  // one-time creation response, never in the listing).
  await page.getByRole('link', { name: /^Billing$/ }).click();
  await page.getByRole('link', { name: /^Keys$/ }).click();
  await expect(page.getByText('tok_live_DEMO_PLAINTEXT')).not.toBeVisible();

  // 4. trigger billing-export — navigate to Billing sub-tab, type period, submit.
  await page.getByRole('link', { name: /^Billing$/ }).click();
  await page.getByPlaceholder(/YYYY-MM/).fill('2026-05');
  await page.getByRole('button', { name: /trigger billing export/i }).click();
  // Trigger fires the POST; UI clears the period field on success.
  await expect(page.getByPlaceholder(/YYYY-MM/)).toHaveValue('');
});
