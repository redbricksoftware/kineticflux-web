import { test, expect } from '@playwright/test';
import {
  apiLogin,
  createPublishedFlow,
  deleteFlowQuietly,
  loadState,
  loginInBrowser,
  resetVendorStub,
  svcApi,
  VENDOR_URL,
  vendorRequests,
} from './helpers';

test('stopping an active run transitions to Cancelled and aborts the in-flight HTTP request at the vendor', async ({ page }) => {
  const state = loadState();
  const token = await apiLogin(state.users.orgAOwner.email);
  const flowName = `Real Stop Flow ${Date.now()}`;
  let flowId: string | undefined;

  await resetVendorStub();
  await loginInBrowser(page, state.users.orgAOwner.email);

  try {
    const graph = {
      nodes: [
        {
          id: 't1',
          type: 'component',
          position: { x: 80, y: 120 },
          data: { componentId: 'generic.manual_trigger', componentVersion: 1 },
        },
        {
          id: 'h1',
          type: 'component',
          position: { x: 360, y: 120 },
          data: {
            componentId: 'kineticflux.http_request',
            componentVersion: 10,
            method: 'GET',
            url: `${VENDOR_URL}/slow/30000`,
            timeoutSeconds: 60,
            maxAttempts: 1,
          },
        },
      ],
      edges: [
        { id: 'e1', source: 't1', sourceHandle: 'trigger', target: 'h1', targetHandle: 'body' },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    };

    const created = await createPublishedFlow(token, state.orgA.id, flowName, graph);
    flowId = created.flowId;

    const enqueued = await svcApi<{ flowRunId: string }>(
      'POST',
      `/organizations/${state.orgA.id}/flows/${flowId}/runs`,
      token,
      { inputs: {} },
    );
    expect(enqueued.status).toBe(201);
    const runId = enqueued.body.flowRunId;

    await expect
      .poll(async () => {
        const reqs = await vendorRequests();
        return reqs.some((r) => r.path.startsWith('/slow/30000'));
      }, { intervals: [200], timeout: 20_000 })
      .toBe(true);

    await page.goto(`/runs/${runId}`);
    const stopButton = page.getByRole('button', { name: /^stop$/i });
    await expect(stopButton).toBeVisible();
    await stopButton.click();

    await expect(page.getByText(/cancelled/i).first()).toBeVisible({ timeout: 20_000 });

    await expect
      .poll(async () => {
        const reqs = await vendorRequests();
        return reqs.some((r) => r.path.startsWith('/slow/30000') && r.closedEarly === true);
      }, { intervals: [250], timeout: 15_000 })
      .toBe(true);
  } finally {
    await deleteFlowQuietly(token, state.orgA.id, flowId);
  }
});
