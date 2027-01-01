import { test, expect, type Page } from '@playwright/test';

const ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const WH_FLOW_ID = 'flow-webhook-secret-1';
const INPUT_FLOW_ID = 'flow-input-check-1';
const ROTATED_SECRET = 'whsec_test_once_123456';

const WEBHOOK_MANIFEST = {
  componentId: 'generic.webhook_trigger',
  vendor: 'generic',
  name: 'webhook_trigger',
  displayName: 'Webhook',
  description: 'Receives HTTP webhooks',
  icon: 'Webhook',
  category: 'TRIGGER',
  kind: 'TRIGGER',
  version: 1,
  changelog: [],
  webhookSignature: true,
  inputs: [],
  outputs: [{ name: 'body', displayName: 'Body', type: 'HANDLE', handleType: 'json' }],
};

const FLOW_INPUT_MANIFEST = {
  componentId: 'generic.flow_input_trigger',
  vendor: 'generic',
  name: 'flow_input_trigger',
  displayName: 'Flow Input',
  description: 'Typed manual inputs',
  icon: 'Play',
  category: 'TRIGGER',
  kind: 'TRIGGER',
  version: 1,
  changelog: [],
  inputs: [],
  outputs: [{ name: 'count', displayName: 'Count', type: 'HANDLE', handleType: 'json' }],
};

const HTTP_MANIFEST = {
  componentId: 'generic.http_request',
  vendor: 'generic_http',
  vendorDisplayName: 'HTTP',
  name: 'http_request',
  displayName: 'HTTP Request',
  description: 'Makes an HTTP request',
  icon: 'Globe',
  category: 'CONNECTOR',
  kind: 'ACTION',
  version: 10,
  changelog: [],
  inputs: [{ name: 'url', displayName: 'URL', type: 'STRING', required: true }],
  outputs: [{ name: 'body', displayName: 'Body', type: 'HANDLE', handleType: 'json' }],
};

async function installMocks(
  page: Page,
  opts: {
    flowId: string;
    nodes: Array<Record<string, unknown>>;
    edges?: Array<Record<string, unknown>>;
    published?: boolean;
    firstRunError?: { status: number; message: string };
    withTrigger?: boolean;
    rotatedSecret?: string;
  },
) {
  await page.addInitScript(
    ({ orgId, flowId, nodes, edges, published, firstRunError, withTrigger, rotatedSecret, manifests }) => {
      const copied: string[] = [];
      (window as unknown as { __copiedTexts?: string[] }).__copiedTexts = copied;
      const clipboardStub = {
        writeText: async (text: string) => {
          copied.push(text);
        },
        readText: async () => copied[copied.length - 1] ?? '',
      };
      try {
        Object.defineProperty(navigator, 'clipboard', { value: clipboardStub, configurable: true });
      } catch {
        // fallback if non-configurable
      }

      const runRequests: Array<{ method: string; path: string; body: Record<string, unknown> | null }> = [];
      (window as unknown as { __runRequests?: typeof runRequests }).__runRequests = runRequests;
      let runAttempts = 0;

      const ver = {
        flowVersionId: 'ver-1',
        flowId,
        versionNumber: 1,
        data: { nodes, edges: edges ?? [], viewport: { x: 0, y: 0, zoom: 1 } },
        createdAt: '2026-06-01T10:00:00.000Z',
        createdByUserId: '33333333-3333-3333-3333-333333333333',
      };
      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Test Flow',
        description: '',
        icon: 'Workflow',
        gradient: '0',
        isActive: true,
        basedOnTemplateId: null,
        publishedVersionId: published ? 'ver-1' : null,
        draftVersionId: 'ver-1',
        flowFailureContact: null,
        createdAt: '2026-06-01T10:00:00.000Z',
        updatedAt: '2026-06-01T10:00:00.000Z',
        draftVersion: ver,
        publishedVersion: published ? ver : null,
      };

      const perms = ['ORGANIZATION_READ', 'ORGANIZATION_UPDATE', 'FLOW_READ', 'FLOW_EDIT', 'FLOW_EXECUTE', 'FLOW_PUBLISH'];
      const origOpen = XMLHttpRequest.prototype.open;
      const origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...rest: unknown[]) {
        (this as unknown as Record<string, string>)['__mockMethod'] = String(method).toUpperCase();
        (this as unknown as Record<string, string>)['__mockUrl'] = String(url);
        return (origOpen as unknown as (...args: unknown[]) => void).apply(this, [method, url, ...rest]);
      };
      XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null, ...rest: unknown[]) {
        const rawUrl = (this as unknown as Record<string, string>)['__mockUrl'] ?? '';
        const method = (this as unknown as Record<string, string>)['__mockMethod'] ?? 'GET';
        let parsed: URL;
        try {
          parsed = new URL(rawUrl, window.location.origin);
        } catch {
          return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
        }
        const path = parsed.pathname;
        const parsedBody =
          typeof body === 'string' && body.length > 0
            ? (() => {
                try {
                  return JSON.parse(body) as Record<string, unknown>;
                } catch {
                  return null;
                }
              })()
            : null;

        const respond = (status: number, data: unknown) => {
          const text = JSON.stringify(data);
          Object.defineProperty(this, 'readyState', { value: 4, configurable: true });
          Object.defineProperty(this, 'status', { value: status, configurable: true });
          Object.defineProperty(this, 'responseText', { value: text, configurable: true });
          Object.defineProperty(this, 'response', { value: text, configurable: true });
          Object.defineProperty(this, 'responseURL', { value: parsed.toString(), configurable: true });
          setTimeout(() => {
            this.dispatchEvent(new Event('readystatechange'));
            this.dispatchEvent(new Event('load'));
            this.dispatchEvent(new Event('loadend'));
          }, 0);
        };

        if (path === '/auth/login' && method === 'POST') {
          const b64u = (v: unknown) => btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          const now = Math.floor(Date.now() / 1000);
          const token = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({
            sub: '33333333-3333-3333-3333-333333333333',
            username: 'bryce@acme.com',
            iat: now,
            exp: now + 900,
            tokenVersion: 0,
            userPermissions: [{ organizationId: orgId, permissions: perms }],
          })}.${b64u('mock-sig')}`;
          return respond(200, {
            accessToken: token,
            user: {
              userId: '33333333-3333-3333-3333-333333333333',
              emailOrUserName: 'bryce@acme.com',
              name: 'Bryce Deneen',
              preferredLanguage: 'en',
              preferredTheme: 'light',
              isAccountActive: true,
              mustChangePassword: false,
            },
          });
        }
        if (path === '/auth/useraccess') return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
        if (path === '/organizations') return respond(200, [{ organizationId: orgId, name: 'Acme Corp', slug: 'acme' }]);
        if (path === `/organizations/${orgId}`) return respond(200, { organizationId: orgId, name: 'Acme Corp', slug: 'acme' });
        if (path === `/organizations/${orgId}/flows` && method === 'GET') return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}/triggers` && method === 'GET') {
          return respond(
            200,
            withTrigger
              ? [{ triggerId: 'trig-1', vertexId: 'wh1', kind: 'WEBHOOK', isEnabled: true, config: { secretProvenance: 'PLATFORM_MINTED' } }]
              : [],
          );
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/triggers/by-vertex/wh1/rotate` && method === 'PATCH') {
          return respond(200, { triggerId: 'trig-1', vertexId: 'wh1', signingSecret: rotatedSecret });
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/runs` && method === 'POST') {
          runRequests.push({ method, path, body: parsedBody });
          runAttempts += 1;
          if (firstRunError && runAttempts === 1) {
            return respond(firstRunError.status, { message: firstRunError.message });
          }
          return respond(201, { flowRunId: 'run-input-1' });
        }
        if (path === `/organizations/${orgId}/runs/run-input-1` && method === 'GET') {
          return respond(200, { flowRunId: 'run-input-1', flowId, organizationId: orgId, status: 'SUCCEEDED' });
        }
        if (path === `/organizations/${orgId}/runs/run-input-1/vertex-results` && method === 'GET') {
          return respond(200, [{ flowRunVertexResultId: 'vr-1', vertexId: 'fi1', status: 'BUILT' }]);
        }
        if (path === `/organizations/${orgId}/runs`) return respond(200, []);
        if (path.includes('/components') && !path.includes('component-drift')) return respond(200, manifests);
        if (path.includes('/component-drift')) return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
        if (path.includes('/consent/pending')) return respond(200, []);
        if (path.includes('/notifications/unread-count')) return respond(200, { count: 0 });
        if (path.includes('/notifications')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/dashboard/kpis')) {
          const zero = { current: 0, previous: 0, deltaPct: 0, deltaDirection: 'FLAT' };
          return respond(200, { activeConnectors: zero, eventsPerMin: zero, errorRatePct: zero, avgLatencyMs: zero, slaCompliancePct: zero });
        }
        if (path.includes('/dashboard/')) return respond(200, []);
        if (path.includes('/connectors')) return respond(200, []);
        if (path.includes('/todos')) return respond(200, []);
        if (path.includes('/deliveries')) return respond(200, { deliveries: [], unverified: [], nextCursor: null });
        if (path.includes('/triggers')) return respond(200, []);
        if (path.includes('/diagnoses')) return respond(200, []);
        if (path.includes('/interface')) return respond(422, { message: 'Not callable' });
        if (path.includes('/templates')) return respond(200, []);
        if (path.includes('/flow-drift-summary')) return respond(200, { items: [] });
        return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
      };

      const origFetch = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        let pathname = rawUrl;
        try {
          pathname = new URL(rawUrl, window.location.origin).pathname;
        } catch {
          // keep raw
        }
        if (pathname.endsWith('/notifications/stream') || pathname.endsWith('/events')) {
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              init?.signal?.addEventListener('abort', () => {
                try { controller.close(); } catch { /* closed */ }
              }, { once: true });
            },
          });
          return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        return origFetch(input, init);
      };
    },
    {
      orgId: ORG_ID,
      flowId: opts.flowId,
      nodes: opts.nodes,
      edges: opts.edges ?? [],
      published: opts.published ?? false,
      firstRunError: opts.firstRunError ?? null,
      withTrigger: opts.withTrigger ?? false,
      rotatedSecret: opts.rotatedSecret ?? ROTATED_SECRET,
      manifests: [WEBHOOK_MANIFEST, FLOW_INPUT_MANIFEST, HTTP_MANIFEST],
    },
  );
}

async function signInAndOpenFlow(page: Page, flowId: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByLabel(/email/i).fill('bryce@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });
  await page.evaluate((id) => {
    window.history.pushState({}, '', `/flows/${id}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, flowId);
  await expect(page.getByTestId('pill-container')).toBeVisible({ timeout: 15_000 });
}

test('webhook signing secret warns on leave while unseen, copies while masked, and clears warning', async ({ page }) => {
  await installMocks(page, {
    flowId: WH_FLOW_ID,
    withTrigger: true,
    nodes: [{ id: 'wh1', type: 'component', position: { x: 200, y: 160 }, data: { componentId: 'generic.webhook_trigger', componentVersion: 1 } }],
  });
  await signInAndOpenFlow(page, WH_FLOW_ID);

  const secretGroup = page.locator('.react-flow__node[data-id="wh1"]').getByRole('group', { name: /signing secret/i });
  await expect(secretGroup).toBeVisible();

  await secretGroup.getByRole('button', { name: /^Rotate$/i }).click();
  await page.getByRole('dialog').getByRole('button', { name: /rotate/i }).click();

  const secretInput = secretGroup.getByLabel(/signing secret/i);
  await expect(secretInput).toHaveValue(/^•+$/);
  await expect(secretInput).not.toHaveValue(ROTATED_SECRET);

  let leaveDialogCount = 0;
  page.once('dialog', async (d) => {
    leaveDialogCount += 1;
    await d.dismiss();
  });
  await page.getByRole('link', { name: /^Flows/i }).click();
  await expect.poll(() => leaveDialogCount).toBe(1);
  await expect(page).toHaveURL(new RegExp(`/flows/${WH_FLOW_ID}$`));

  // Copying without revealing copies the plaintext secret and clears the leave warning.
  await secretGroup.getByRole('button', { name: /copy to clipboard/i }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __copiedTexts?: string[] }).__copiedTexts ?? []))
    .toEqual([ROTATED_SECRET]);

  let afterCopyDialogs = 0;
  page.on('dialog', async (d) => {
    afterCopyDialogs += 1;
    await d.dismiss();
  });
  await page.getByRole('link', { name: /^Flows/i }).click();
  await expect(page).toHaveURL(/\/flows$/, { timeout: 10_000 });
  expect(afterCopyDialogs).toBe(0);
});

test('webhook signing secret reveal shows plaintext and clears leave warning', async ({ page }) => {
  await installMocks(page, {
    flowId: WH_FLOW_ID,
    withTrigger: true,
    nodes: [{ id: 'wh1', type: 'component', position: { x: 200, y: 160 }, data: { componentId: 'generic.webhook_trigger', componentVersion: 1 } }],
  });
  await signInAndOpenFlow(page, WH_FLOW_ID);

  const secretGroup = page.locator('.react-flow__node[data-id="wh1"]').getByRole('group', { name: /signing secret/i });
  await expect(secretGroup).toBeVisible();
  await secretGroup.getByRole('button', { name: /^Rotate$/i }).click();
  await page.getByRole('dialog').getByRole('button', { name: /rotate/i }).click();

  await secretGroup.getByRole('button', { name: /show secret/i }).click();
  await expect(secretGroup.getByLabel(/signing secret/i)).toHaveValue(ROTATED_SECRET);

  let dialogSeen = 0;
  page.on('dialog', async (d) => {
    dialogSeen += 1;
    await d.dismiss();
  });
  await page.getByRole('link', { name: /^Flows/i }).click();
  await expect(page).toHaveURL(/\/flows$/, { timeout: 10_000 });
  expect(dialogSeen).toBe(0);
});

test('flow input dialog blocks invalid numbers inline, stays open on 422, and submits corrected value', async ({ page }) => {
  await installMocks(page, {
    flowId: INPUT_FLOW_ID,
    published: true,
    firstRunError: { status: 422, message: 'Count must be under 10' },
    nodes: [
      {
        id: 'fi1',
        type: 'component',
        position: { x: 200, y: 160 },
        data: {
          componentId: 'generic.flow_input_trigger',
          componentVersion: 1,
          __inputs: [{ name: 'count', type: 'NUMBER', required: true }],
        },
      },
    ],
  });
  await signInAndOpenFlow(page, INPUT_FLOW_ID);

  await page.getByTestId('run-button').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  const countInput = dialog.getByTestId('run-input-count');
  await countInput.fill('abc');
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByTestId('run-submit')).toBeDisabled();

  await countInput.fill('42');
  await expect(dialog.getByTestId('run-submit')).toBeEnabled();
  await dialog.getByTestId('run-submit').click();

  // 422 keeps the dialog open, preserves the entered value, and shows the server error.
  await expect(dialog).toBeVisible();
  await expect(countInput).toHaveValue('42');
  await expect(dialog.getByRole('alert')).toContainText('Count must be under 10');

  await countInput.fill('7');
  await dialog.getByTestId('run-submit').click();
  await expect(page.getByTestId('run-finished-pill')).toBeVisible({ timeout: 10_000 });

  const reqs = await page.evaluate(
    () => (window as unknown as { __runRequests?: Array<{ method: string; path: string; body: Record<string, unknown> }> }).__runRequests ?? [],
  );
  expect(reqs).toHaveLength(2);
  expect(reqs[0]?.body).toMatchObject({ inputs: { count: '42' } });
  expect(reqs[1]?.body).toMatchObject({ inputs: { count: '7' } });
});
