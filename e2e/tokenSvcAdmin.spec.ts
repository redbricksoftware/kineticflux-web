import { test, expect } from '@playwright/test';

// SKIPPED — known upstream blocker: the @kineticflux/token-svc-ui dist bundle
// is published as CommonJS, and Vite's pre-bundling pulls @tanstack/query-core
// into the optimized dep (see node_modules/.vite/deps/@kineticflux_token-svc-ui.js
// — search for "query-core/build/modern/subscribable.cjs"). The result is two
// QueryClient instances at runtime: the host's ESM @tanstack/react-query and
// token-svc-ui's bundled CJS copy. AdminConsole's hooks read from the latter
// and crash with `No QueryClient set, use QueryClientProvider to set one`.
//
// The fix lives upstream — token-svc-ui must mark @tanstack/react-query as
// external in its build (it's already a peerDependency in package.json, so
// the rollup config there needs a matching `external` entry). Once republished
// with externals, drop the .skip and this comment.
//
// Tracked: meta/todo_and_plans/ token-svc-ui externalize-query-core (file a follow-up).
test.skip('platform admin walks the AdminConsole happy path', async ({ page }) => {
  // Auth: log in as the mock PLATFORM_ADMIN user. The MSW auth handlers in
  // web/src/mocks/handlers/auth.ts accept fixture user `platform@redbrick.com`
  // with password `password` and grant a session with PLATFORM_ADMIN
  // permission (see web/src/mocks/fixtures/memberships.ts +
  // permissions.ts). After login the app navigates to the redirect target.
  await page.goto('/login?redirect=%2Fadmin%2Ftoken-svc');
  await page.getByLabel(/email or username/i).fill('platform@redbrick.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/admin\/token-svc/);

  // 1. orgs list
  await expect(page.getByText(/Acme/)).toBeVisible();

  // 2. open org
  await page.getByRole('link', { name: /Acme/ }).click();
  await expect(page).toHaveURL(/\/admin\/token-svc\/orgs\/tok_org_1/);

  // 3. set budget — navigate to the Budget sub-tab and submit a value
  await page.getByRole('tab', { name: /budget/i }).click();
  await page.getByLabel(/cutoff/i).fill('100.00');
  await page.getByRole('button', { name: /save/i }).click();
  await expect(page.getByText(/saved/i)).toBeVisible();

  // 4. issue key — go to Keys sub-tab
  await page.getByRole('tab', { name: /keys/i }).click();
  await page.getByRole('button', { name: /issue key/i }).click();
  await expect(page.getByText(/tok_live_DEMO_PLAINTEXT/)).toBeVisible();

  // 5. trigger billing-export
  await page.getByRole('tab', { name: /billing/i }).click();
  await page.getByRole('button', { name: /trigger export/i }).click();
  await expect(page.getByText(/queued/i)).toBeVisible();
});
