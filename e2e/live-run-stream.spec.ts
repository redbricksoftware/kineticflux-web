import { test, expect, type Page } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-live-stream-1';
const RUN_ID = 'run-live-stream-1';

type SseMode = 'open' | 'unauthorized';

interface TestSseHandle {
  opened: number;
  push: (chunk: string) => void;
  close: () => void;
}

async function setupCanvasWithSse(page: Page, mode: SseMode) {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId, flowId, runId, sseMode }) => {
      const b64u = (v: unknown) =>
        btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const perms = [
        'ORGANIZATION_READ',
        'ORGANIZATION_UPDATE',
        'FLOW_READ',
        'FLOW_EDIT',
        'FLOW_EXECUTE',
        'FLOW_PUBLISH',
        'FLOW_DELETE',
      ];
      const makeToken = () => {
        const now = Math.floor(Date.now() / 1000);
        return `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({
          sub: '33333333-3333-3333-3333-333333333333',
          username: 'alex@acme.com',
          iat: now,
          exp: now + 900,
          tokenVersion: 0,
          userPermissions: [{ organizationId: orgId, permissions: perms }],
        })}.${b64u('mock-sig')}`;
      };
      const user = {
        userId: '33333333-3333-3333-3333-333333333333',
        emailOrUserName: 'alex@acme.com',
        name: 'Alex Morgan',
        preferredLanguage: 'en',
        preferredTheme: 'light',
        isAccountActive: true,
        mustChangePassword: false,
      };

      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Live Stream Flow',
        description: '',
        icon: 'Workflow',
        gradient: '0',
        isActive: true,
        basedOnTemplateId: null,
        publishedVersionId: 'ver-1',
        draftVersionId: 'ver-1',
        flowFailureContact: null,
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
        draftVersion: {
          flowVersionId: 'ver-1',
          flowId,
          versionNumber: 1,
          data: {
            nodes: [
              {
                id: 'n1',
                type: 'component',
                position: { x: 200, y: 200 },
                data: {
                  componentId: 'core.delay',
                  componentVersion: 4,
                  mode: 'duration',
                  durationMs: 10000,
                },
              },
            ],
            edges: [],
            viewport: { x: 0, y: 0, zoom: 1 },
          },
          createdAt: '2026-06-01T00:00:00.000Z',
        },
        publishedVersion: {
          flowVersionId: 'ver-1',
          flowId,
          versionNumber: 1,
          data: {
            nodes: [
              {
                id: 'n1',
                type: 'component',
                position: { x: 200, y: 200 },
                data: {
                  componentId: 'core.delay',
                  componentVersion: 4,
                  mode: 'duration',
                  durationMs: 10000,
                },
              },
            ],
            edges: [],
            viewport: { x: 0, y: 0, zoom: 1 },
          },
          createdAt: '2026-06-01T00:00:00.000Z',
        },
      };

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

        if ((path === '/auth/login' || path === '/auth/refresh_token') && method === 'POST') {
          return respond(200, { accessToken: makeToken(), user });
        }
        if (path === '/auth/useraccess') {
          return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
        }
        if (path === `/organizations/${orgId}/flows`) return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) {
          return respond(200, {
            items: [{ flowVersionId: 'ver-1', flowId, versionNumber: 1, createdAt: '2026-06-01T00:00:00.000Z' }],
            hasMore: false,
          });
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/runs` && method === 'POST') {
          return respond(201, { flowRunId: runId });
        }
        if (path === `/organizations/${orgId}/runs/${runId}` && method === 'GET') {
          return respond(200, {
            flowRunId: runId,
            flowId,
            organizationId: orgId,
            status: 'RUNNING',
            startedAt: new Date().toISOString(),
          });
        }
        if (path === `/organizations/${orgId}/runs/${runId}/vertex-results` && method === 'GET') {
          return respond(200, []);
        }
        if (path === `/organizations/${orgId}/runs`) return respond(200, []);
        if (path === `/organizations/${orgId}/connectors`) return respond(200, []);
        if (path === '/connectors') return respond(200, []);
        if (path.includes('/components') && !path.includes('component-drift')) {
          return respond(200, [
            {
              componentId: 'core.delay',
              vendor: 'core',
              vendorDisplayName: 'Core',
              name: 'delay',
              displayName: 'Delay',
              description: 'Waits for a duration',
              icon: 'Clock',
              category: 'LOGIC',
              kind: 'ACTION',
              version: 4,
              changelog: [],
              inputs: [
                {
                  name: 'mode',
                  displayName: 'Mode',
                  type: 'DROPDOWN',
                  options: ['duration', 'until'],
                  value: 'duration',
                  required: true,
                },
                {
                  name: 'durationMs',
                  displayName: 'Duration',
                  type: 'INTEGER',
                  value: 10000,
                  required: false,
                },
              ],
              outputs: [{ name: 'result', displayName: 'Result', type: 'HANDLE', handleType: 'json' }],
            },
          ]);
        }
        if (path.includes('/component-drift')) {
          return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
        }
        if (path.includes('/consent/pending')) return respond(200, []);
        if (path.includes('/notifications/unread-count')) return respond(200, { count: 0 });
        if (path.includes('/notifications')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/dashboard/kpis')) {
          const zero = { current: 0, previous: 0, deltaPct: 0, deltaDirection: 'FLAT' };
          return respond(200, {
            activeConnectors: zero,
            eventsPerMin: zero,
            errorRatePct: zero,
            avgLatencyMs: zero,
            slaCompliancePct: zero,
          });
        }
        if (path.includes('/dashboard/')) return respond(200, []);
        if (path.includes('/todos')) return respond(200, []);
        if (path.includes('/triggers')) return respond(200, []);
        if (path.includes('/diagnoses')) return respond(200, []);
        if (path.includes('/interface')) return respond(422, { message: 'Not callable' });
        if (path.includes('/flow-drift-summary')) return respond(200, { items: [] });

        return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
      };

      const encoder = new TextEncoder();
      const pendingControllers = new Set<ReadableStreamDefaultController<Uint8Array>>();
      const sseHandle: TestSseHandle = {
        opened: 0,
        push(chunk: string) {
          const bytes = encoder.encode(chunk);
          for (const ctrl of pendingControllers) {
            try {
              ctrl.enqueue(bytes);
            } catch {
              // stream already closed
            }
          }
        },
        close() {
          for (const ctrl of pendingControllers) {
            try {
              ctrl.close();
            } catch {
              // stream already closed
            }
          }
          pendingControllers.clear();
        },
      };
      (window as unknown as { __testSse?: TestSseHandle }).__testSse = sseHandle;

      const origFetch = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        let pathname = rawUrl;
        try {
          pathname = new URL(rawUrl, window.location.origin).pathname;
        } catch {
          // keep raw
        }
        if (pathname.endsWith('/notifications/stream')) {
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              init?.signal?.addEventListener(
                'abort',
                () => {
                  try {
                    controller.close();
                  } catch {
                    // closed
                  }
                },
                { once: true },
              );
            },
          });
          return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        if (pathname.endsWith(`/organizations/${orgId}/runs/${runId}/events`)) {
          if (sseMode === 'unauthorized') {
            return new Response(JSON.stringify({ statusCode: 401, message: 'Unauthorized' }), {
              status: 401,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          sseHandle.opened += 1;
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              pendingControllers.add(controller);
              init?.signal?.addEventListener(
                'abort',
                () => {
                  pendingControllers.delete(controller);
                  try {
                    controller.close();
                  } catch {
                    // closed
                  }
                },
                { once: true },
              );
            },
          });
          return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        return origFetch(input, init);
      };
    },
    { orgId: ACME_ORG_ID, flowId: FLOW_ID, runId: RUN_ID, sseMode: mode },
  );

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('alex@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });

  await page.evaluate(
    (targetUrl) => {
      window.history.pushState({}, '', targetUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
    `/flows/${FLOW_ID}`,
  );
  await expect(page.getByTestId('test-run-button')).toBeVisible({ timeout: 15_000 });
}

test('healthy open SSE stream updates step live and never shows Reconnecting pill', async ({ page }) => {
  await setupCanvasWithSse(page, 'open');

  await page.getByTestId('test-run-button').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __testSse?: TestSseHandle }).__testSse?.opened ?? 0)).toBe(1);

  await page.evaluate((runId) => {
    const sse = (window as unknown as { __testSse: TestSseHandle }).__testSse;
    const ts = new Date().toISOString();
    sse.push('retry: 5000\n\n');
    sse.push(`event: run-started\ndata: ${JSON.stringify({ type: 'run-started', runId, ts })}\n\n`);
    sse.push(`event: vertex-started\ndata: ${JSON.stringify({ type: 'vertex-started', runId, vertexId: 'n1', ts })}\n\n`);
    sse.push(': heartbeat\n\n');
  }, RUN_ID);

  await expect(page.locator('[data-status="building"]')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByTestId('pill-stream-status-chip')).toHaveCount(0);

  // Hold the healthy stream open and assert the reconnecting chip never appears.
  await page.waitForTimeout(1_600);
  await page.evaluate(() => {
    const sse = (window as unknown as { __testSse: TestSseHandle }).__testSse;
    sse.push(': heartbeat\n\n');
  });
  await expect(page.getByTestId('pill-stream-status-chip')).toHaveCount(0);

  await page.evaluate((runId) => {
    const sse = (window as unknown as { __testSse: TestSseHandle }).__testSse;
    const ts = new Date().toISOString();
    sse.push(`event: vertex-built\ndata: ${JSON.stringify({ type: 'vertex-built', runId, vertexId: 'n1', ts })}\n\n`);
    sse.push(`event: run-finished\ndata: ${JSON.stringify({ type: 'run-finished', runId, status: 'SUCCEEDED', ts })}\n\n`);
    sse.close();
  }, RUN_ID);

  await expect(page.getByTestId('run-finished-pill')).toBeVisible({ timeout: 5_000 });
  await expect(page.locator('[data-status="built"]')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByTestId('pill-stream-status-chip')).toHaveCount(0);
});

test('repeated 401 SSE rejections show Reconnecting then Live updates lost', async ({ page }) => {
  await setupCanvasWithSse(page, 'unauthorized');

  await page.getByTestId('test-run-button').click();

  const chip = page.getByTestId('pill-stream-status-chip');
  await expect(chip).toBeVisible({ timeout: 5_000 });
  await expect(chip).toHaveText('Reconnecting…');
  await expect(chip).toHaveText('Live updates lost', { timeout: 15_000 });
});
