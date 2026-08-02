import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// flow-run.spec.ts — CI-gated MOCKED coverage of the flow+run critical
// journey (WEB-QUAL-034): create a flow, see it on the Flows list, open its
// canvas, trigger a run, and confirm the run reaches a terminal status.
//
// Flow/run creation and the run trigger go through the API directly (like
// e2e/live/03-flow-canvas.spec.ts's own setup/teardown) rather than through
// the TemplatesCatalogModal creation UI or the canvas's Run button — both are
// out of scope for a non-canvas-owned mocked smoke test (see
// src/mocks/handlers/flows.ts for the backing mock surface). The Flows LIST
// page (this agent's territory) and the canvas's initial render are asserted
// through the UI.
//
// Two mocked-mode constraints shaped this file (verified empirically while
// writing it — see meta task WEB-QUAL-034):
//   1. `page.request.*` bypasses the browser's MSW Service Worker entirely
//      (it talks straight to the Vite dev server, which has no
//      /organizations/* route) — every API-level call here runs through
//      `apiFetch`, which executes inside the PAGE's JS context via
//      `page.evaluate`, where MSW does intercept it.
//   2. The mock auth handlers' Set-Cookie for kf_refresh does not persist as
//      a real browser cookie in this MSW setup, so a `page.goto()` AFTER
//      establishing a session causes a full reload that loses the in-memory
//      access token and bounces to /login. Every navigation after login here
//      is client-side (NavLink clicks), never a second `page.goto()`.
//
// bryce@acme.com is OWNER on Acme (FLOW_READ/EDIT/EXECUTE); diana@acme.com is
// OPERATOR on Acme (FLOW_READ/EXECUTE, NOT FLOW_EDIT) — see
// src/mocks/fixtures/{users,memberships,permissions}.ts.
// ---------------------------------------------------------------------------

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const BRYCE_USER_ID = '33333333-3333-3333-3333-333333333333';
const DIANA_USER_ID = '55555555-5555-5555-5555-555555555555';

/**
 * Mints a mock-shaped bearer token (header.payload.signature, each base64)
 * entirely test-side and issues `fetch(path)` from inside the page's JS
 * context so MSW's Service Worker intercepts it. The mock decode helper
 * (src/mocks/handlers/_auth.ts decodeBearer) only reads `sub` — no signature
 * check, "frontend only decodes... without verifying" per fixtures/jwt.ts's
 * own doc comment — so a self-minted token is a legitimate, low-risk
 * API-level test-setup shortcut scoped to this mocked suite only.
 */
async function apiFetch<T>(
  page: Page,
  userId: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ userId, method, path, body }) => {
      const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
      const payload = btoa(JSON.stringify({ sub: userId }));
      const token = `${header}.${payload}.sig`;
      const res = await fetch(path, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : undefined };
    },
    { userId, method, path, body },
  ) as Promise<{ status: number; body: T }>;
}

test.describe('Flow + run lifecycle (mocked)', () => {
  let flowId: string | null = null;

  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/email or username/i).fill('bryce@acme.com');
    await page.getByLabel(/password/i).fill('password');
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });
  });

  test.afterEach(async ({ page }) => {
    if (flowId) {
      await apiFetch(page, BRYCE_USER_ID, 'DELETE', `/organizations/${ACME_ORG_ID}/flows/${flowId}`).catch(() => undefined);
      flowId = null;
    }
  });

  test('create → list → open canvas → trigger a run that reaches a terminal status', async ({ page }) => {
    const flowName = `E2E Mocked Flow ${Date.now()}`;

    const created = await apiFetch<{ flowId: string }>(
      page,
      BRYCE_USER_ID,
      'POST',
      `/organizations/${ACME_ORG_ID}/flows`,
      { name: flowName, description: '' },
    );
    expect(created.status).toBe(201);
    flowId = created.body.flowId;

    // Client-side nav (NavLink), not page.goto — see file header.
    await page.getByRole('link', { name: /^Flows/i }).click();
    await expect(page).toHaveURL(/\/flows$/);
    const row = page.getByTestId(`flow-row-${flowId}`);
    await expect(row).toBeVisible({ timeout: 10_000 });
    await expect(row).toContainText(flowName);

    // Opening it navigates into the canvas; confirm it renders (the same
    // drop-target assertion e2e/live/03-flow-canvas.spec.ts uses for its
    // "canvas renders without errors" case).
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/flows/${flowId}$`), { timeout: 10_000 });
    await expect(page.locator('[data-testid="flow-canvas-drop"]')).toBeVisible({ timeout: 20_000 });

    // Trigger a run (the mocked suite has no worker, so
    // src/mocks/handlers/flows.ts resolves it to SUCCEEDED synchronously)
    // and confirm the run detail reflects a terminal status.
    const runRes = await apiFetch<{ flowRunId: string }>(
      page,
      BRYCE_USER_ID,
      'POST',
      `/organizations/${ACME_ORG_ID}/flows/${flowId}/runs`,
      {},
    );
    expect(runRes.status).toBe(201);
    expect(runRes.body.flowRunId).toBeTruthy();

    const runDetailRes = await apiFetch<{ status: string; flowId: string }>(
      page,
      BRYCE_USER_ID,
      'GET',
      `/organizations/${ACME_ORG_ID}/runs/${runRes.body.flowRunId}`,
    );
    expect(runDetailRes.status).toBe(200);
    expect(runDetailRes.body.flowId).toBe(flowId);
    expect(['SUCCEEDED', 'FAILED', 'CANCELLED', 'TIMED_OUT']).toContain(runDetailRes.body.status);
  });

  test('deleting a flow removes it from the org flows list', async ({ page }) => {
    const flowName = `E2E Mocked Flow Delete ${Date.now()}`;
    const created = await apiFetch<{ flowId: string }>(
      page,
      BRYCE_USER_ID,
      'POST',
      `/organizations/${ACME_ORG_ID}/flows`,
      { name: flowName },
    );
    expect(created.status).toBe(201);
    const createdFlowId = created.body.flowId;

    const beforeList = await apiFetch<{ items: { flowId: string }[] }>(
      page,
      BRYCE_USER_ID,
      'GET',
      `/organizations/${ACME_ORG_ID}/flows`,
    );
    expect(beforeList.body.items.some((f) => f.flowId === createdFlowId)).toBe(true);

    const del = await apiFetch(page, BRYCE_USER_ID, 'DELETE', `/organizations/${ACME_ORG_ID}/flows/${createdFlowId}`);
    expect(del.status).toBe(204);

    const afterList = await apiFetch<{ items: { flowId: string }[] }>(
      page,
      BRYCE_USER_ID,
      'GET',
      `/organizations/${ACME_ORG_ID}/flows`,
    );
    expect(afterList.body.items.some((f) => f.flowId === createdFlowId)).toBe(false);
    // Already deleted — nothing left for afterEach to clean up.
  });

  test('creating a flow without FLOW_EDIT is rejected (OPERATOR)', async ({ page }) => {
    // diana@acme.com is OPERATOR on Acme: FLOW_READ + FLOW_EXECUTE, but NOT
    // FLOW_EDIT (src/mocks/fixtures/permissions.ts) — the same gate that
    // hides the "New flow" button for her in e2e/rbac.spec.ts. This asserts
    // the server-equivalent mock enforces it too, not just the UI affordance.
    const res = await apiFetch(
      page,
      DIANA_USER_ID,
      'POST',
      `/organizations/${ACME_ORG_ID}/flows`,
      { name: `Should not be created ${Date.now()}` },
    );
    expect(res.status).toBe(403);
  });
});
