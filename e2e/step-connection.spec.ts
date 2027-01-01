import { test, expect } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-step-conn-1';

test('Step connection can be edited in the step panel, cleared to public address, and undone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId, flowId }) => {
      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Step Connection Verification Flow',
        description: '',
        icon: 'Workflow',
        gradient: '0',
        isActive: true,
        basedOnTemplateId: null,
        publishedVersionId: null,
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
                position: { x: 180, y: 180 },
                data: {
                  componentId: 'generic.http_request',
                  componentVersion: 10,
                  url: 'https://postman-echo.com/post',
                },
              },
            ],
            edges: [],
            viewport: { x: 0, y: 0, zoom: 1 },
          },
          createdAt: '2026-06-01T00:00:00.000Z',
        },
        publishedVersion: null,
      };

      const instances = [
        {
          connectorInstanceId: 'ci-http-1',
          organizationId: orgId,
          connectorId: 'conn-http',
          connectorVendor: 'generic_http',
          connectorDisplayName: 'HTTP',
          connectorIcon: null,
          connectorStatus: 'GA',
          connectorAllowedAuthTypes: ['BEARER'],
          name: 'Partner API',
          secretRefId: 'sec-1',
          authType: 'BEARER',
          enabled: true,
          lastUsedAt: null,
          createdAt: '2026-06-01T00:00:00.000Z',
          updatedAt: '2026-06-01T00:00:00.000Z',
          createdBy: null,
          environment: 'PRODUCTION',
          lastTestStatus: 'VERIFIED',
          lastTestedAt: '2026-06-01T00:00:00.000Z',
          metadata: null,
        },
      ];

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
          'CONNECTOR_MANAGE',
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
        if (path === '/organizations') {
          return respond(200, [{ organizationId: orgId, name: 'Acme Corp', slug: 'acme' }]);
        }
        if (path === `/organizations/${orgId}`) {
          return respond(200, { organizationId: orgId, name: 'Acme Corp', slug: 'acme' });
        }
        if (path === `/organizations/${orgId}/flows`) return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'PATCH') {
          const parsedBody = typeof body === 'string' ? (JSON.parse(body) as { data?: typeof flow.draftVersion.data }) : {};
          const savedPayloads = ((window as unknown as { __savedFlowPayloads?: unknown[] }).__savedFlowPayloads ??= []);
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
        if (path === `/organizations/${orgId}/connectors`) return respond(200, instances);
        if (path === '/connectors') return respond(200, []);
        if (path.includes('/components') && !path.includes('component-drift')) {
          return respond(200, [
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
                {
                  name: 'connectorInstanceId',
                  displayName: 'Connection (optional)',
                  type: 'CONNECTOR_INSTANCE',
                  vendor: 'generic_http',
                  required: false,
                },
              ],
              outputs: [{ name: 'body', displayName: 'Body', type: 'HANDLE', handleType: 'json' }],
            },
          ]);
        }
        if (path.includes('/component-drift')) return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
        if (path === `/organizations/${orgId}/runs`) return respond(200, []);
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
    { orgId: ACME_ORG_ID, flowId: FLOW_ID },
  );

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('bryce@acme.com');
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

  const cardBadge = page.getByTestId('connector-instance-card-connectorInstanceId');
  await expect(cardBadge).toBeVisible({ timeout: 15_000 });
  await expect(cardBadge).toContainText('No connection (public address)');

  // Clicking the card badge opens the step panel with the connection combobox focused
  await cardBadge.click();
  const panel = page.getByTestId('node-editor-panel');
  await expect(panel).toBeVisible();
  const combo = panel.getByRole('combobox', { name: 'Connection (optional)' });
  await expect(combo).toBeFocused();

  // Select Partner API
  await page.getByTestId('connector-instance-combobox-option-ci-http-1').dispatchEvent('mousedown');
  await expect(cardBadge).toContainText('Partner API');
  await expect(combo).toHaveValue('Partner API');
  await expect(page.getByTestId('save-button')).toBeVisible();

  // Canvas undo restores No connection (public address)
  await page.getByTestId('canvas-undo-button').click();
  await expect(cardBadge).toContainText('No connection (public address)');
  await expect(combo).toHaveValue('No connection (public address)');

  // Re-select Partner API and clear via No connection (public address)
  await combo.focus();
  await page.getByTestId('connector-instance-combobox-option-ci-http-1').dispatchEvent('mousedown');
  await expect(cardBadge).toContainText('Partner API');
  await combo.focus();
  await page.getByTestId('connector-instance-combobox-empty-option').dispatchEvent('mousedown');
  await expect(cardBadge).toContainText('No connection (public address)');
  await expect(combo).toHaveValue('No connection (public address)');

  // Save the flow and confirm the cleared connection key is removed (not saved as "")
  await page.getByTestId('save-button').click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __savedFlowPayloads?: unknown[] }).__savedFlowPayloads?.length ?? 0),
    )
    .toBe(1);
  const savedNodeData = await page.evaluate(() => {
    const payloads = (window as unknown as { __savedFlowPayloads?: Array<{ data?: { nodes?: Array<{ data?: Record<string, unknown> }> } }> }).__savedFlowPayloads ?? [];
    return payloads[0]?.data?.nodes?.[0]?.data ?? {};
  });
  expect(Object.hasOwn(savedNodeData, 'connectorInstanceId')).toBe(false);

  // Navigate away and back to confirm the persisted graph still shows no connection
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
  await expect(page.getByTestId('connector-instance-card-connectorInstanceId')).toContainText(
    'No connection (public address)',
    { timeout: 15_000 },
  );
});
