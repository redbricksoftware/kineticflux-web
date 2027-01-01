import { test, expect } from '@playwright/test';
import {
  apiLogin,
  createPublishedFlow,
  deleteFlowQuietly,
  GATEWAY_URL,
  loadState,
  loginInBrowser,
  readRunEvents,
  svcApi,
  VENDOR_URL,
} from './helpers';

test('organizations cannot read or mutate each other across REST APIs or SSE streams', async ({ page }) => {
  const state = loadState();
  const tokenA = await apiLogin(state.users.orgAOwner.email);
  const tokenB = await apiLogin(state.users.orgBOwner.email);
  let orgBFlowId: string | undefined;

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
            url: `${VENDOR_URL}/slow/5000`,
            timeoutSeconds: 15,
            maxAttempts: 1,
          },
        },
      ],
      edges: [
        { id: 'e1', source: 't1', sourceHandle: 'trigger', target: 'h1', targetHandle: 'body' },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    };

    const orgBFlow = await createPublishedFlow(tokenB, state.orgB.id, `Org B Private ${Date.now()}`, graph);
    orgBFlowId = orgBFlow.flowId;

    const orgBRun = await svcApi<{ flowRunId: string }>(
      'POST',
      `/organizations/${state.orgB.id}/flows/${orgBFlowId}/runs`,
      tokenB,
      { inputs: {} },
    );
    expect(orgBRun.status).toBe(201);
    const orgBRunId = orgBRun.body.flowRunId;

    const paths = [
      `/organizations/${state.orgB.id}/flows`,
      `/organizations/${state.orgB.id}/flows/${orgBFlowId}`,
      `/organizations/${state.orgB.id}/runs/${orgBRunId}`,
      `/organizations/${state.orgB.id}/secret-refs`,
      `/organizations/${state.orgB.id}/invitations`,
    ];
    for (const path of paths) {
      // Otherwise a wrong address would look like a refusal.
      const own = await svcApi('GET', path, tokenB);
      expect(own.status, `expected Org B to read ${path}`).toBe(200);
      const res = await svcApi('GET', path, tokenA);
      expect([403, 404], `expected Org A refused on ${path}, got ${res.status}`).toContain(res.status);
    }

    const sseController = new AbortController();
    const sseRes = await fetch(`${GATEWAY_URL}/organizations/${state.orgB.id}/runs/${orgBRunId}/events`, {
      headers: {
        authorization: `Bearer ${tokenA}`,
        accept: 'text/event-stream',
      },
      signal: sseController.signal,
    });
    expect([401, 403, 404], `expected Org A refused on Org B SSE stream, got ${sseRes.status}`).toContain(sseRes.status);
    sseController.abort();
    expect(await readRunEvents(tokenB, state.orgB.id, orgBRunId)).toContain('run-finished');

    await loginInBrowser(page, state.users.orgAViewer.email);
    await page.goto('/home');
    await expect(page.getByRole('main')).toBeVisible();
    await page.goto('/flows');
    await expect(page.getByRole('main')).toBeVisible();
    await page.goto('/logs');
    await expect(page.getByRole('main')).toBeVisible();

    for (const denied of ['/secrets', `/organizations/${state.orgA.id}/settings/connectors`, '/admin/users']) {
      await page.goto(denied);
      await expect(page.getByText(/don't have permission to view this page/i)).toBeVisible();
    }
  } finally {
    await deleteFlowQuietly(tokenB, state.orgB.id, orgBFlowId);
  }
});
