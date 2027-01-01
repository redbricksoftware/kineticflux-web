import { test, expect } from '@playwright/test';
import {
  apiLogin,
  createPublishedFlow,
  deleteFlowQuietly,
  loadState,
  loginInBrowser,
  resetVendorStub,
  signWebhook,
  svcApi,
  SVC_URL,
  VENDOR_URL,
  vendorRequests,
} from './helpers';

test('incoming signed webhook triggers an HTTP POST to the vendor stub and records success', async ({ page }) => {
  const state = loadState();
  const token = await apiLogin(state.users.orgAOwner.email);
  const flowName = `Real Webhook Flow ${Date.now()}`;
  let flowId: string | undefined;

  await resetVendorStub();
  await loginInBrowser(page, state.users.orgAOwner.email);

  try {
    const graph = {
      nodes: [
        {
          id: 'wh1',
          type: 'component',
          position: { x: 80, y: 120 },
          data: { componentId: 'generic.webhook_trigger', componentVersion: 1, requireSignature: true },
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
            headers: { 'x-e2e-source': 'webhook-journey' },
            timeoutSeconds: 10,
            maxAttempts: 1,
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'wh1', sourceHandle: 'body', target: 'h1', targetHandle: 'body' },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    };

    const created = await createPublishedFlow(token, state.orgA.id, flowName, graph);
    flowId = created.flowId;
    const secret = created.triggerSecrets.find((t) => t.vertexId === 'wh1')?.signingSecret;
    expect(secret, 'publish must reveal one-time webhook signingSecret').toBeTruthy();

    const triggersRes = await svcApi<Array<{ triggerId: string; vertexId: string }>>(
      'GET',
      `/organizations/${state.orgA.id}/flows/${flowId}/triggers`,
      token,
    );
    expect(triggersRes.status).toBe(200);
    const triggerId = triggersRes.body.find((t) => t.vertexId === 'wh1')?.triggerId;
    expect(triggerId, 'triggerId must exist after publish').toBeTruthy();

    const rawBody = JSON.stringify({ orderId: 'ord-real-42', total: 199 });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = signWebhook(rawBody, secret!, ts);

    const hookRes = await fetch(`${SVC_URL}/webhooks/${flowId}/${triggerId}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-kf-timestamp': ts,
        'x-kf-signature': sig,
      },
      body: rawBody,
    });
    expect(hookRes.status, `webhook ingress status ${hookRes.status}`).toBe(202);
    const hookBody = (await hookRes.json()) as { flowRunId?: string };
    expect(hookBody.flowRunId).toBeTruthy();

    await expect
      .poll(async () => {
        const reqs = await vendorRequests();
        return reqs.find((r) => r.path === '/echo' && r.method === 'POST') ?? null;
      }, { intervals: [300], timeout: 30_000 })
      .not.toBeNull();

    const reqs = await vendorRequests();
    const hit = reqs.find((r) => r.path === '/echo' && r.method === 'POST');
    expect(hit?.headers['x-e2e-source']).toBe('webhook-journey');
    expect(hit?.body).toEqual({ orderId: 'ord-real-42', total: 199 });

    await page.goto(`/runs/${hookBody.flowRunId}`);
    await expect(page.getByText(/succeeded/i).first()).toBeVisible({ timeout: 20_000 });
  } finally {
    await deleteFlowQuietly(token, state.orgA.id, flowId);
  }
});
