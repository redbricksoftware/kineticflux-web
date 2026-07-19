import { test, expect } from './helpers/test-fixture';
import { attachDiagnostics } from './helpers/page-diagnostics';
import { getCachedAccessToken, getOrgId } from './helpers/auth';

// ---------------------------------------------------------------------------
// 17-rerun-ux.spec.ts
//
// End-to-end walk of the rerun-UX feature (spec 2026-07-18-rerun-ux):
//   1. API-provision a flow with a single vertex that deterministically FAILS
//      at run time (no network/connector/secret dependency — see
//      FAILING_GRAPH below), publish it, and enqueue a run.
//   2. Poll until that run reaches FAILED. REQUIRES a live runner worker
//      draining the queue — this is the one step that actually needs the
//      full local stack (svc + worker + web), not just svc + web.
//   3. From the run-inspect page, use the rerun split-button's primary
//      action ("Re-run with original input") and assert we land on a new
//      run's inspect page with a 2-entry rerun-chain strip.
//   4. From the Runs & Logs page, find that rerun's row, assert its chain
//      badge reads "2", fire ANOTHER rerun from the row's lazy-preflight
//      rerun menu, and assert the chain strip on the resulting 3rd run
//      shows all 3 entries.
//
// Run against a live stack: KF_TEST_PASSWORD=... npm run e2e:live -- 17-rerun-ux
// (svc + worker + web must all be running — see playwright.live.config.ts).
// ---------------------------------------------------------------------------

/**
 * Single component vertex, no edges. `core.json-transform` with
 * operation=parse requires its `data` input to be a STRING (it throws
 * `'parse requires data to be a string'` otherwise) — but svc's publish-time
 * completeness check requires an `Input.data`-typed field to be an OBJECT
 * (or null), never a string. Handing it a plain object therefore satisfies
 * every save/publish-time structural + completeness check while guaranteeing
 * a build()-time throw the very first time a worker actually executes the
 * vertex. No trigger vertex, connector, secret, or network call is needed —
 * the run fails purely from its own (deliberately wrong) static config.
 */
const FAILING_GRAPH = {
  nodes: [
    {
      id: 'json-transform-1',
      type: 'component',
      position: { x: 0, y: 0 },
      data: {
        componentId: 'core.json-transform',
        operation: 'parse',
        data: { note: 'deliberately not a JSON string — forces a parse failure' },
      },
    },
  ],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
};

interface RunDetail {
  status: string;
}

test.describe('Rerun UX (chain building)', () => {
  test('failed run → header rerun → row rerun → 3-entry chain', async ({ page }) => {
    // Two real run-and-wait round trips against a live worker; well past the
    // Playwright default per-test timeout.
    test.setTimeout(5 * 60 * 1000);

    const diag = attachDiagnostics(page);
    const token = await getCachedAccessToken(page);
    const orgId = await getOrgId(page);
    const flowName = `E2E Rerun Chain ${Date.now()}`;
    let flowId: string | undefined;

    async function api<T = unknown>(method: 'GET' | 'POST' | 'PATCH', path: string, data?: unknown): Promise<{ status: number; body: T }> {
      const res = await page.request.fetch(path, {
        method,
        headers: { Authorization: `Bearer ${token}` },
        data,
      });
      const body = (await res.json()) as T;
      return { status: res.status(), body };
    }

    async function fetchRun(flowRunId: string): Promise<RunDetail> {
      const { status, body } = await api<RunDetail>('GET', `/organizations/${orgId}/runs/${flowRunId}`);
      expect(status, `GET run ${flowRunId} returned ${status}`).toBe(200);
      return body;
    }

    try {
      // ---- Step 1: provision + publish the deliberately-failing flow -------
      const created = await api<{ flowId: string }>('POST', `/organizations/${orgId}/flows`, {
        name: flowName,
        description: '',
      });
      expect(created.status, `create flow returned ${created.status}`).toBe(201);
      flowId = created.body.flowId;

      const patched = await api('PATCH', `/organizations/${orgId}/flows/${flowId}`, { data: FAILING_GRAPH });
      expect(patched.status, `save graph returned ${patched.status}`).toBe(200);

      const published = await api('POST', `/organizations/${orgId}/flows/${flowId}/publish`);
      expect(published.status, `publish returned ${published.status}`).toBe(200);

      // ---- Step 2: enqueue the run and wait for it to FAIL -----------------
      const enqueued = await api<{ flowRunId: string }>('POST', `/organizations/${orgId}/flows/${flowId}/runs`, {
        inputs: { seed: 'e2e-rerun-fixture' },
      });
      expect(enqueued.status, `enqueue run returned ${enqueued.status}`).toBe(201);
      const run1Id = enqueued.body.flowRunId;

      await expect.poll(
        async () => (await fetchRun(run1Id)).status,
        {
          timeout: 120_000,
          message: 'Waiting for the fixture run to reach a terminal status — requires a live runner worker draining the queue.',
        },
      ).toBe('FAILED');

      // ---- Step 3: rerun from the run-inspect header's split-button --------
      // Not scoped to a <header> locator — AppShell's global Topbar is ALSO an
      // HTML <header>, so `page.locator('header')` is ambiguous on this page.
      // The rerun action's label ("Re-run with original input") is unique to
      // RerunMenu, so a page-level role query is both simpler and unambiguous.
      await page.goto(`/organizations/${orgId}/runs/${run1Id}/inspect`);
      const headerRerunButton = page.getByRole('button', { name: /original/i });
      await expect(headerRerunButton).toBeVisible({ timeout: 20_000 });
      await headerRerunButton.click();

      await page.waitForURL(
        (url) => /\/runs\/[^/]+\/inspect$/.test(url.pathname) && !url.pathname.includes(run1Id),
        { timeout: 20_000 },
      );
      const run2Id = page.url().match(/\/runs\/([^/]+)\/inspect$/)?.[1];
      expect(run2Id, `could not extract rerun id from ${page.url()}`).toBeTruthy();

      const chainStripV2 = page.getByRole('list', { name: /rerun chain/i });
      await expect(chainStripV2).toBeVisible({ timeout: 20_000 });
      await expect(chainStripV2.getByRole('listitem')).toHaveCount(2);

      // ---- Step 4: find the rerun's row on Runs & Logs, check the chain badge, fire another rerun ----
      await page.goto('/logs');
      await expect(page.getByText('Loading…')).not.toBeVisible({ timeout: 15_000 });

      const searchInput = page.getByPlaceholder(/search/i).first();
      await searchInput.fill(flowName);
      // Both chain entries share this flow name — confirms the search scoped
      // us down to exactly this fixture's 2 runs before we touch a row.
      await expect(page.locator('tbody tr')).toHaveCount(2, { timeout: 10_000 });

      const run2Row = page.locator(`[data-testid="run-row-${run2Id}"]`);
      await expect(run2Row).toBeVisible({ timeout: 10_000 });
      await expect(run2Row.getByRole('button', { name: /2 runs/i })).toBeVisible({ timeout: 10_000 });

      // RowRerunButton: icon button (exact "Rerun" label) that lazily fetches
      // rerunOptions on click, then swaps itself for the RerunMenu split-button.
      await run2Row.getByRole('button', { name: 'Rerun', exact: true }).click();
      const row2RerunButton = run2Row.getByRole('button', { name: /original/i });
      await expect(row2RerunButton).toBeVisible({ timeout: 10_000 });
      await row2RerunButton.click();

      await page.waitForURL(
        (url) => /\/runs\/[^/]+\/inspect$/.test(url.pathname) && !url.pathname.includes(run1Id) && !url.pathname.includes(run2Id ?? ''),
        { timeout: 20_000 },
      );

      // ---- Step 5: chain has grown to 3 on the new run's inspect page ------
      const chainStripV3 = page.getByRole('list', { name: /rerun chain/i });
      await expect(chainStripV3).toBeVisible({ timeout: 20_000 });
      await expect(chainStripV3.getByRole('listitem')).toHaveCount(3);

      expect(diag.consoleErrors, `console errors:\n${diag.consoleErrors.join('\n')}`).toHaveLength(0);
      expect(diag.networkErrors, `5xx:\n${diag.networkErrors.join('\n')}`).toHaveLength(0);
    } finally {
      if (flowId) {
        await page.request.delete(
          `/organizations/${orgId}/flows/${flowId}`,
          { headers: { Authorization: `Bearer ${token}` } },
        ).catch(() => undefined);
      }
    }
  });
});
