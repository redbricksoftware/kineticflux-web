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
} from './helpers';

test('live SSE run updates arrive through the gateway without reconnecting pills', async ({ page }) => {
  const state = loadState();
  const token = await apiLogin(state.users.orgAOwner.email);
  const flowName = `Real Live SSE ${Date.now()}`;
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
          id: 's1',
          type: 'component',
          position: { x: 340, y: 120 },
          data: {
            componentId: 'kineticflux.http_request',
            componentVersion: 10,
            method: 'GET',
            url: `${VENDOR_URL}/slow/1500`,
            timeoutSeconds: 15,
            maxAttempts: 1,
          },
        },
        {
          id: 's2',
          type: 'component',
          position: { x: 640, y: 120 },
          data: {
            componentId: 'kineticflux.http_request',
            componentVersion: 10,
            method: 'POST',
            url: `${VENDOR_URL}/echo`,
            bodyType: 'json',
            timeoutSeconds: 15,
            maxAttempts: 1,
          },
        },
      ],
      edges: [
        { id: 'e1', source: 't1', sourceHandle: 'trigger', target: 's1', targetHandle: 'body' },
        { id: 'e2', source: 's1', sourceHandle: 'body', target: 's2', targetHandle: 'body' },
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

    await page.goto(`/runs/${enqueued.body.flowRunId}`);
    await expect(page.getByText(/reconnecting|live updates lost/i)).toHaveCount(0);
    await expect(page.getByText(/succeeded/i).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/reconnecting|live updates lost/i)).toHaveCount(0);
  } finally {
    await deleteFlowQuietly(token, state.orgA.id, flowId);
  }
});
