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

// Org A's runsMinScheduleIntervalSeconds is lowered to 30s via the normal
// platform-admin run-settings route in seed.mjs, and svc runs with
// SCHEDULE_POLL_INTERVAL_SECONDS=2. Expected wait: ~35–45 seconds (ceiling 75s).
test('published 30-second schedule fires automatically and executes to completion', async ({ page }) => {
  test.setTimeout(120_000);

  const state = loadState();
  const token = await apiLogin(state.users.orgAOwner.email);
  const flowName = `Real Schedule Flow ${Date.now()}`;
  let flowId: string | undefined;

  await resetVendorStub();
  await loginInBrowser(page, state.users.orgAOwner.email);

  try {
    const graph = {
      nodes: [
        {
          id: 'sched1',
          type: 'component',
          position: { x: 80, y: 120 },
          data: {
            componentId: 'generic.schedule_trigger',
            componentVersion: 2,
            frequency: 'seconds',
            interval: 30,
            timezone: 'UTC',
          },
        },
        {
          id: 'h1',
          type: 'component',
          position: { x: 380, y: 120 },
          data: {
            componentId: 'kineticflux.http_request',
            componentVersion: 10,
            method: 'POST',
            url: `${VENDOR_URL}/echo`,
            bodyType: 'json',
            body: { source: 'schedule-check' },
            timeoutSeconds: 10,
            maxAttempts: 1,
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'sched1', sourceHandle: 'trigger', target: 'h1', targetHandle: 'body' },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    };

    const created = await createPublishedFlow(token, state.orgA.id, flowName, graph);
    flowId = created.flowId;

    await expect
      .poll(async () => {
        const reqs = await vendorRequests();
        return reqs.some((r) => r.path === '/echo' && r.method === 'POST');
      }, { intervals: [1_000], timeout: 75_000 })
      .toBe(true);

    const runsRes = await svcApi<Array<{ flowRunId: string; status: string }>>(
      'GET',
      `/organizations/${state.orgA.id}/flows/${flowId}/runs`,
      token,
    );
    expect(runsRes.status).toBe(200);
    const finished = runsRes.body.find((r) => r.status === 'SUCCEEDED');
    expect(finished, `expected a SUCCEEDED scheduled run, got ${JSON.stringify(runsRes.body)}`).toBeTruthy();

    await page.goto(`/runs/${finished!.flowRunId}`);
    await expect(page.getByText(/succeeded/i).first()).toBeVisible();
  } finally {
    await deleteFlowQuietly(token, state.orgA.id, flowId);
  }
});
