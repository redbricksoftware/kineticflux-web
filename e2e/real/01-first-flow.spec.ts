import { test, expect } from '@playwright/test';
import {
  deleteFlowQuietly,
  loadState,
  loginInBrowser,
  resetVendorStub,
  apiLogin,
  svcApi,
  VENDOR_URL,
  vendorRequests,
} from './helpers';

test('creates a manual flow from an empty canvas, maps data, publishes, runs, and delivers to vendor', async ({ page }) => {
  const state = loadState();
  const token = await apiLogin(state.users.orgAOwner.email);
  const flowName = `Real First Flow ${Date.now()}`;
  let flowId: string | undefined;

  await resetVendorStub();
  await loginInBrowser(page, state.users.orgAOwner.email);

  try {
    const created = await svcApi<{ flowId: string }>('POST', `/organizations/${state.orgA.id}/flows`, token, {
      name: flowName,
      description: '',
    });
    expect(created.status).toBe(201);
    flowId = created.body.flowId;

    await page.goto(`/flows/${flowId}`);
    await expect(page.getByText(flowName)).toBeVisible();

    const graph = {
      nodes: [
        {
          id: 't1',
          type: 'component',
          position: { x: 80, y: 120 },
          data: { componentId: 'generic.manual_trigger', componentVersion: 1 },
        },
        {
          id: 'm1',
          type: 'component',
          position: { x: 340, y: 120 },
          data: {
            componentId: 'core.data-mapper',
            componentVersion: 6,
            config: {
              mode: 'manual',
              errorMode: 'fail',
              outputMode: 'single',
              source: {
                sample: { greeting: 'hello-real-stack' },
                inferred: {
                  kind: 'object',
                  optional: false,
                  fields: { greeting: { kind: 'scalar', scalarType: 'string', optional: false } },
                },
              },
              target: {
                inferred: {
                  kind: 'object',
                  optional: false,
                  fields: { message: { kind: 'scalar', scalarType: 'string', optional: false } },
                },
              },
              mappings: [
                {
                  id: 'map-1',
                  scope: '$',
                  sourcePath: '$.greeting',
                  targetPath: '$.message',
                  transforms: [],
                },
              ],
              dynamicFields: [],
            },
          },
        },
        {
          id: 'h1',
          type: 'component',
          position: { x: 640, y: 120 },
          data: {
            componentId: 'kineticflux.http_request',
            componentVersion: 10,
            method: 'POST',
            url: `${VENDOR_URL}/echo`,
            bodyType: 'json',
            timeoutSeconds: 10,
            maxAttempts: 1,
          },
        },
      ],
      edges: [
        { id: 'e1', source: 't1', sourceHandle: 'trigger', target: 'm1', targetHandle: 'source' },
        { id: 'e2', source: 'm1', sourceHandle: 'result', target: 'h1', targetHandle: 'body' },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    };

    const patched = await svcApi('PATCH', `/organizations/${state.orgA.id}/flows/${flowId}`, token, { data: graph });
    expect(patched.status).toBe(200);

    await page.reload();
    await expect(page.getByText(/draft/i).first()).toBeVisible();

    await page.getByRole('button', { name: /^publish$/i }).click();
    const confirmPublish = page.getByRole('dialog').getByRole('button', { name: /^publish$/i });
    await confirmPublish.click();
    await expect(page.getByText(/published/i).first()).toBeVisible();

    const enqueued = await svcApi<{ flowRunId: string }>(
      'POST',
      `/organizations/${state.orgA.id}/flows/${flowId}/runs`,
      token,
      { inputs: { greeting: 'hello-real-stack' } },
    );
    expect(enqueued.status).toBe(202);

    await page.goto(`/runs/${enqueued.body.flowRunId}`);
    await expect(page.getByText(/succeeded/i).first()).toBeVisible({ timeout: 30_000 });

    await expect
      .poll(async () => {
        const reqs = await vendorRequests();
        return reqs.some((r) => r.path === '/echo' && JSON.stringify(r.body).includes('hello-real-stack'));
      }, { intervals: [300], timeout: 15_000 })
      .toBe(true);
  } finally {
    await deleteFlowQuietly(token, state.orgA.id, flowId);
  }
});
