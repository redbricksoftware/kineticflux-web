import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// rbac.spec.ts — CI-gated MOCKED coverage of the RBAC critical journey
// (WEB-QUAL-034). Mirrors e2e/live/11-rbac.spec.ts's unauthenticated-guard
// cases plus authenticated-but-insufficiently-permissioned cases, so it can
// run against MSW in the default `npm run e2e` CI job.
//
// Every authenticated case below logs in via the redirect-param flow (visit
// the target route while unauthenticated -> RequireAuth bounces to
// /login?redirect=<target> -> submit -> LoginPage's onSubmit does a
// CLIENT-SIDE navigate(redirect) to land on the target) rather than
// `login()` + a second `page.goto()`. A second page.goto after establishing
// a session triggers a full reload, and the mock kf_refresh cookie does not
// actually persist in this MSW setup (verified empirically), so a reload
// loses the in-memory session and bounces back to /login — see the same note
// in flow-run.spec.ts.
//
// Mock roles (src/mocks/fixtures/{users,memberships,permissions}.ts):
//   - platform@redbrick.com — PLATFORM_ADMIN (platform-level)
//   - bryce@acme.com        — OWNER on Acme (FLOW_READ/EDIT/EXECUTE, no PLATFORM_ADMIN)
//   - diana@acme.com        — OPERATOR on Acme (FLOW_READ/EXECUTE, NOT FLOW_EDIT)
// ---------------------------------------------------------------------------

async function loginTo(page: Page, emailOrUserName: string, targetPath: string) {
  await page.goto(targetPath);
  await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
  await page.getByLabel(/email or username/i).fill(emailOrUserName);
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
}

test.describe('RBAC — unauthenticated access guard (mocked)', () => {
  // Use a fresh, empty browser context for every test in this describe block
  // so it doesn't inherit an authenticated session from a prior test file.
  test.use({ storageState: { cookies: [], origins: [] } });

  const PROTECTED_ROUTES = ['/flows', '/home', '/logs', '/secrets', '/admin/users'];

  for (const route of PROTECTED_ROUTES) {
    test(`${route} redirects an unauthenticated user to /login`, async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
    });
  }
});

test.describe('RBAC — authenticated authorization gates (mocked)', () => {
  test('a PLATFORM_ADMIN can open /admin/users', async ({ page }) => {
    await loginTo(page, 'platform@redbrick.com', '/admin/users');
    await expect(page).toHaveURL(/\/admin\/users/, { timeout: 10_000 });
    await expect(page.getByRole('heading', { name: /^Users$/i })).toBeVisible({ timeout: 10_000 });
  });

  test('a non-platform-admin org OWNER is denied /admin/users', async ({ page }) => {
    await loginTo(page, 'bryce@acme.com', '/admin/users');
    await expect(page).toHaveURL(/\/admin\/users/); // guard renders in-place, doesn't redirect
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('heading', { name: /^Users$/i })).not.toBeVisible();
  });

  test('an org member with FLOW_EDIT sees the "New flow" action', async ({ page }) => {
    await loginTo(page, 'bryce@acme.com', '/flows');
    await expect(page).toHaveURL(/\/flows$/, { timeout: 10_000 });
    // Scoped to <main> — the Sidebar's expanded "Flows" section has its own
    // "New flow" quick-add link, so an unscoped locator hits both.
    await expect(page.getByRole('main').getByRole('button', { name: /new flow/i })).toBeVisible({ timeout: 10_000 });
  });

  test('an org member without FLOW_EDIT (OPERATOR) does not see the "New flow" action', async ({ page }) => {
    await loginTo(page, 'diana@acme.com', '/flows');
    // Wait for the page to finish loading before asserting absence, so this
    // isn't a false negative from catching the page mid-render.
    await expect(page.getByRole('heading', { name: /^Flows$/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('main').getByRole('button', { name: /new flow/i })).not.toBeVisible();
  });
});
