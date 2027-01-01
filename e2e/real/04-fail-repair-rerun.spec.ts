import { test, expect } from '@playwright/test';
import {
  apiLogin,
  createPublishedFlow,
  deleteFlowQuietly,
  expectRunStatus,
  loadState,
  loginInBrowser,
  resetVendorStub,
  svcApi,
  VENDOR_URL,
  vendorRequests,
} from './helpers';

test('failed run is inspected from logs, repaired, republished, and rerun as a 2-entry chain', async ({ page }) => {
  const state = loadState();
  const token = await apiLogin(state.users.orgAOwner.email);
  const flowName = `Real Repair Rerun ${Date.now()}`;
  let flowId: string | undefined;

  await resetVendorStub();
  await loginInBrowser(page, state.users.orgAOwner.email);

  try {
    const graphWithUrl = (url: string) => ({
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
            method: 'POST',
            url,
            bodyType: 'json',
            body: { probe: 'repair-check' },
            timeoutSeconds: 10,
            maxAttempts: 1,
          },
        },
      ],
      edges: [
        { id: 'e1', source: 't1', sourceHandle: 'trigger', target: 'h1', targetHandle: 'body' },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    });

    const created = await createPublishedFlow(token, state.orgA.id, flowName, graphWithUrl(`${VENDOR_URL}/fail-503`));
    flowId = created.flowId;

    const firstRun = await svcApi<{ flowRunId: string }>(
      'POST',
      `/organizations/${state.orgA.id}/flows/${flowId}/runs`,
      token,
      { inputs: {} },
    );
    expect(firstRun.status).toBe(201);
    const firstRunId = firstRun.body.flowRunId;

    await expect
      .poll(async () => {
        const res = await svcApi<{ status: string }>('GET', `/organizations/${state.orgA.id}/runs/${firstRunId}`, token);
        return res.body.status;
      }, { intervals: [300], timeout: 30_000 })
      .toBe('FAILED');

    await page.goto('/logs');
    await page.getByTestId(`run-row-${firstRunId}`).getByRole('link', { name: flowName }).click();
    await expect(page).toHaveURL(new RegExp(`/runs/${firstRunId}/inspect$`));
    await expectRunStatus(page, 'Error');

    const patched = await svcApi('PATCH', `/organizations/${state.orgA.id}/flows/${flowId}`, token, {
      data: graphWithUrl(`${VENDOR_URL}/echo`),
    });
    expect(patched.status).toBe(200);
    const republished = await svcApi('POST', `/organizations/${state.orgA.id}/flows/${flowId}/publish`, token);
    expect(republished.status).toBe(200);

    await page.reload();
    await page.getByRole('button', { name: /re-run/i }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: /run published v\d+/i }).click();

    await expect(page).not.toHaveURL(new RegExp(`/runs/${firstRunId}`), { timeout: 15_000 });
    await expectRunStatus(page, 'Completed');
    await expect(page.getByRole('list', { name: 'Rerun chain' }).getByRole('listitem')).toHaveCount(2);

    await expect
      .poll(async () => {
        const reqs = await vendorRequests();
        return reqs.some((r) => r.path === '/echo');
      }, { intervals: [300], timeout: 10_000 })
      .toBe(true);
  } finally {
    await deleteFlowQuietly(token, state.orgA.id, flowId);
  }
});
