import { test, expect } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-clean-edges-1';
const RUN_ID = 'run-clean-edges-1';

test('saving a flow while viewing a completed run strips run edge styles from the saved graph', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId, flowId, runId }) => {
      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Clean Edge Graph Flow',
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
                position: { x: 100, y: 160 },
                data: { componentId: 'generic.manual_trigger', componentVersion: 1 },
              },
              {
                id: 'n2',
                type: 'component',
                position: { x: 520, y: 160 },
                data: {
                  componentId: 'generic.http_request',
                  componentVersion: 10,
                  url: 'https://postman-echo.com/get',
                },
              },
            ],
            edges: [
              {
                id: 'e1',
                source: 'n1',
                sourceHandle: 'payload',
                target: 'n2',
                targetHandle: 'url',
                style: { stroke: '#f59e0b', strokeWidth: 2 },
              },
            ],
            viewport: { x: 0, y: 0, zoom: 1 },
          },
          createdAt: '2026-06-01T00:00:00.000Z',
        },
        publishedVersion: {
          flowVersionId: 'ver-1',
          flowId,
          versionNumber: 1,
          data: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
          createdAt: '2026-06-01T00:00:00.000Z',
        },
      };

      const savedPayloads: Array<{ data?: { edges?: Array<Record<string, unknown>> } }> = [];
      (window as unknown as { __savedPayloads?: typeof savedPayloads }).__savedPayloads = savedPayloads;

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

        const perms = [
          'ORGANIZATION_READ',
          'ORGANIZATION_UPDATE',
          'FLOW_READ',
          'FLOW_EDIT',
          'FLOW_EXECUTE',
          'FLOW_PUBLISH',
          'FLOW_DELETE',
        ];
        if (path === '/auth/login' && method === 'POST') {
          const b64u = (v: unknown) =>
            btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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
        if (path === '/auth/useraccess') {
          return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
        }
        if (path === '/organizations') return respond(200, [{ organizationId: orgId, name: 'Acme Corp', slug: 'acme' }]);
        if (path === `/organizations/${orgId}`) return respond(200, { organizationId: orgId, name: 'Acme Corp', slug: 'acme' });
        if (path === `/organizations/${orgId}/flows`) return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'PATCH') {
          const parsedBody = typeof body === 'string' ? (JSON.parse(body) as { data?: typeof flow.draftVersion.data }) : {};
          savedPayloads.push(parsedBody);
          if (parsedBody.data) {
            flow.draftVersion = { ...flow.draftVersion, data: parsedBody.data };
          }
          return respond(200, flow);
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) {
          return respond(200, {
            items: [{ flowVersionId: 'ver-1', flowId, versionNumber: 1, createdAt: '2026-06-01T00:00:00.000Z' }],
            hasMore: false,
          });
        }
        if (path === `/organizations/${orgId}/runs/${runId}` && method === 'GET') {
          return respond(200, { flowRunId: runId, flowId, organizationId: orgId, status: 'SUCCEEDED' });
        }
        if (path === `/organizations/${orgId}/runs/${runId}/vertex-results` && method === 'GET') {
          return respond(200, [
            { flowRunVertexResultId: 'vr-1', vertexId: 'n1', status: 'BUILT' },
            { flowRunVertexResultId: 'vr-2', vertexId: 'n2', status: 'BUILT' },
          ]);
        }
        if (path === `/organizations/${orgId}/runs`) return respond(200, []);
        if (path === `/organizations/${orgId}/connectors`) return respond(200, []);
        if (path === '/connectors') return respond(200, []);
        if (path.includes('/components') && !path.includes('component-drift')) {
          return respond(200, [
            {
              componentId: 'generic.manual_trigger',
              vendor: 'generic',
              vendorDisplayName: 'Trigger',
              name: 'manual_trigger',
              displayName: 'Manual trigger',
              description: 'Runs manually',
              icon: 'Play',
              category: 'TRIGGER',
              kind: 'TRIGGER',
              version: 1,
              changelog: [],
              inputs: [],
              outputs: [{ name: 'payload', displayName: 'Payload', type: 'HANDLE', handleType: 'json' }],
            },
            {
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
              inputs: [
                { name: 'url', displayName: 'URL', type: 'STRING', required: true },
                { name: 'method', displayName: 'Method', type: 'STRING', required: false },
              ],
              outputs: [{ name: 'body', displayName: 'Body', type: 'HANDLE', handleType: 'json' }],
            },
          ]);
        }
        if (path.includes('/component-drift')) return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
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
    { orgId: ACME_ORG_ID, flowId: FLOW_ID, runId: RUN_ID },
  );

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('bryce@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });

  await page.evaluate(
    (targetUrl) => {
      window.history.pushState({}, '', targetUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
    `/flows/${FLOW_ID}?run=${RUN_ID}`,
  );

  // Confirm the run status actually painted the edge green on screen.
  const edgePath = page.locator('.react-flow__edge-path').first();
  await expect(edgePath).toBeVisible({ timeout: 15_000 });
  await expect(edgePath).toHaveCSS('stroke', 'rgb(16, 185, 129)', { timeout: 10_000 });

  // Edit an unwired field on the HTTP Request step so Save becomes enabled while the run overlay is active.
  await page.getByText('HTTP Request').first().click();
  const panel = page.getByTestId('node-editor-panel');
  await expect(panel).toBeVisible();
  await panel.getByRole('textbox').first().fill('POST');
  await page.getByTestId('save-button').click();

  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __savedPayloads?: unknown[] }).__savedPayloads?.length ?? 0),
    )
    .toBe(1);

  const savedEdges = await page.evaluate(() => {
    const payloads = (window as unknown as { __savedPayloads?: Array<{ data?: { edges?: Array<Record<string, unknown>> } }> }).__savedPayloads ?? [];
    return payloads[0]?.data?.edges ?? [];
  });
  expect(savedEdges).toHaveLength(1);
  expect(savedEdges[0]?.style).toBeUndefined();
  expect(Object.hasOwn(savedEdges[0] ?? {}, 'style')).toBe(false);

  // Navigate away and reopen the flow without ?run= to confirm the saved graph stays clean.
  await page.evaluate(() => {
    window.history.pushState({}, '', '/flows');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page).toHaveURL(/\/flows$/, { timeout: 10_000 });
  await page.evaluate(
    (targetUrl) => {
      window.history.pushState({}, '', targetUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
    `/flows/${FLOW_ID}`,
  );
  const reloadedEdge = page.locator('.react-flow__edge-path').first();
  await expect(reloadedEdge).toBeVisible({ timeout: 15_000 });
  await expect(reloadedEdge).not.toHaveCSS('stroke', 'rgb(16, 185, 129)');
});
