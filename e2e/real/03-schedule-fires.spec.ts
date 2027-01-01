import { test, expect } from '@playwright/test';
import {
  apiLogin,
  createPublishedFlow,
  deleteFlowQuietly,
  expectRunStatus,
  loadState,
  loginInBrowser,
  resetVendorStub,
  runPage,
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

    // The vendor has the request a moment before the run has ended.
    let finishedRunId: string | undefined;
    await expect
      .poll(async () => {
        const runs = await svcApi<Array<{ flowRunId: string; status: string }>>('GET', `/organizations/${state.orgA.id}/runs?flowId=${flowId}`, token);
        expect(runs.status).toBe(200);
        finishedRunId = runs.body.find((r) => r.status === 'SUCCEEDED')?.flowRunId;
        return runs.body.map((r) => r.status);
      }, { intervals: [500], timeout: 20_000 })
      .toContain('SUCCEEDED');

    await page.goto(runPage(state.orgA.id, finishedRunId!));
    await expectRunStatus(page, 'Completed');
  } finally {
    await deleteFlowQuietly(token, state.orgA.id, flowId);
  }
});
