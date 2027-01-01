import { test, expect } from '@playwright/test';
import {
  apiLogin,
  createPublishedFlow,
  deleteFlowQuietly,
  GATEWAY_URL,
  loadState,
  loginInBrowser,
  readRunEvents,
  resetVendorStub,
  svcApi,
  VENDOR_URL,
} from './helpers';

test('a run is followed live on the canvas through the event stream of the gateway', async ({ page }) => {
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

    // Started on the canvas, so the page listens from the first step on.
    await page.goto(`/flows/${flowId}`);
    const stream = page.waitForResponse((res) => /\/runs\/[^/]+\/events/.test(res.url()));
    await page.getByTestId('test-run-button').click();
    const response = await stream;
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/event-stream');
    expect(response.url().startsWith(GATEWAY_URL)).toBe(true);

    // The slow step is seen while it works, which only a live event can show in time.
    await expect(page.locator('.react-flow__node[data-id="s1"] [data-status="building"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('run-finished-pill')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-status="built"]')).toHaveCount(3);
    await expect(page.getByTestId('pill-stream-status-chip')).toHaveCount(0);

    // The same stream, read without the page: the events come from the gateway, in order.
    const second = await svcApi<{ flowRunId: string }>('POST', `/organizations/${state.orgA.id}/flows/${flowId}/runs`, token, { inputs: {} });
    expect(second.status).toBe(201);
    const events = await readRunEvents(token, state.orgA.id, second.body.flowRunId);
    expect(events.filter((name) => name === 'vertex-built')).toHaveLength(3);
    expect(events.at(-1)).toBe('run-finished');
  } finally {
    await deleteFlowQuietly(token, state.orgA.id, flowId);
  }
});
