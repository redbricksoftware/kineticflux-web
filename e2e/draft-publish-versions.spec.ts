import { test, expect } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-lifecycle-1';

test('draft flow starts unpublished, runs test, publishes first version, edits v2, and reverts to v1 clearing undo history', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId, flowId }) => {
      const v1Data = {
        nodes: [
          {
            id: 'n1',
            type: 'component',
            position: { x: 180, y: 160 },
            data: {
              componentId: 'generic.http_request',
              componentVersion: 10,
              url: 'https://postman-echo.com/get',
            },
          },
        ],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      };

      const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
      const versions: Array<{
        flowVersionId: string;
        flowId: string;
        versionNumber: number;
        data: typeof v1Data;
        createdAt: string;
        createdByUserId: string;
      }> = [];
      let flow: {
        flowId: string;
        organizationId: string;
        name: string;
        description: string;
        icon: string;
        gradient: string;
        isActive: boolean;
        basedOnTemplateId: null;
        publishedVersionId: string | null;
        draftVersionId: string | null;
        flowFailureContact: null;
        createdAt: string;
        updatedAt: string;
        draftVersion: (typeof versions)[number] | null;
        publishedVersion: (typeof versions)[number] | null;
      } | null = null;
      const requests: Array<{ method: string; path: string; body: unknown }> = [];
      (window as unknown as { __lifecycleRequests?: typeof requests }).__lifecycleRequests = requests;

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
        const parsedBody = typeof body === 'string' && body.length > 0 ? (() => { try { return JSON.parse(body) as unknown; } catch { return body; } })() : null;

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
        if (path === '/auth/useraccess') return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
        if (path === '/organizations') return respond(200, [{ organizationId: orgId, name: 'Acme Corp', slug: 'acme' }]);
        if (path === `/organizations/${orgId}`) return respond(200, { organizationId: orgId, name: 'Acme Corp', slug: 'acme' });

        if (path === `/organizations/${orgId}/flows` && method === 'GET') {
          return respond(200, { items: flow ? [flow] : [], nextCursor: null });
        }
        if (path === `/organizations/${orgId}/flows` && method === 'POST') {
          requests.push({ method, path, body: parsedBody });
          const req = (parsedBody ?? {}) as { name?: string };
          const v1 = {
            flowVersionId: 'ver-1',
            flowId,
            versionNumber: 1,
            data: clone(v1Data),
            createdAt: '2026-06-01T10:00:00.000Z',
            createdByUserId: '33333333-3333-3333-3333-333333333333',
          };
          versions.push(v1);
          flow = {
            flowId,
            organizationId: orgId,
            name: req.name ?? 'Lifecycle Flow',
            description: '',
            icon: 'Workflow',
            gradient: '0',
            isActive: true,
            basedOnTemplateId: null,
            publishedVersionId: null,
            draftVersionId: 'ver-1',
            flowFailureContact: null,
            createdAt: '2026-06-01T10:00:00.000Z',
            updatedAt: '2026-06-01T10:00:00.000Z',
            draftVersion: v1,
            publishedVersion: null,
          };
          return respond(201, flow);
        }
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') {
          return respond(200, flow);
        }
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'PATCH') {
          requests.push({ method, path, body: parsedBody });
          const req = (parsedBody ?? {}) as { data?: typeof v1Data };
          if (flow && req.data) {
            const nextNum = versions.length + 1;
            const nextVer = {
              flowVersionId: `ver-${nextNum}`,
              flowId,
              versionNumber: nextNum,
              data: clone(req.data),
              createdAt: `2026-06-01T10:0${nextNum}:00.000Z`,
              createdByUserId: '33333333-3333-3333-3333-333333333333',
            };
            versions.push(nextVer);
            flow = { ...flow, draftVersionId: nextVer.flowVersionId, draftVersion: nextVer };
          }
          return respond(200, flow);
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/publish` && method === 'POST') {
          requests.push({ method, path, body: parsedBody });
          if (flow && flow.draftVersion) {
            flow = { ...flow, publishedVersionId: flow.draftVersionId, publishedVersion: flow.draftVersion };
          }
          return respond(200, { warnings: [] });
        }
        const revertMatch = path.match(new RegExp(`^/organizations/${orgId}/flows/${flowId}/revert/([^/]+)$`));
        if (revertMatch && method === 'POST') {
          requests.push({ method, path, body: parsedBody });
          const target = versions.find((v) => v.flowVersionId === revertMatch[1]);
          if (flow && target) {
            flow = {
              ...flow,
              draftVersionId: target.flowVersionId,
              draftVersion: target,
              publishedVersionId: target.flowVersionId,
              publishedVersion: target,
            };
          }
          return respond(200, flow);
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/versions` && method === 'GET') {
          return respond(200, {
            items: [...versions].reverse().map((v) => ({
              flowVersionId: v.flowVersionId,
              flowId: v.flowId,
              versionNumber: v.versionNumber,
              createdAt: v.createdAt,
              createdByUserId: v.createdByUserId,
            })),
            hasMore: false,
          });
        }
        const verDetail = path.match(new RegExp(`^/organizations/${orgId}/flows/${flowId}/versions/([^/]+)$`));
        if (verDetail && method === 'GET') {
          const found = versions.find((v) => v.flowVersionId === verDetail[1]);
          return respond(found ? 200 : 404, found ?? {});
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/runs` && method === 'POST') {
          requests.push({ method, path, body: parsedBody });
          return respond(201, { flowRunId: 'run-draft-test-1' });
        }
        if (path === `/organizations/${orgId}/runs/run-draft-test-1` && method === 'GET') {
          return respond(200, { flowRunId: 'run-draft-test-1', flowId, organizationId: orgId, status: 'SUCCEEDED' });
        }
        if (path === `/organizations/${orgId}/runs/run-draft-test-1/vertex-results` && method === 'GET') {
          return respond(200, [{ flowRunVertexResultId: 'vr-1', vertexId: 'n1', status: 'BUILT' }]);
        }
        if (path === `/organizations/${orgId}/runs`) return respond(200, []);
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
              inputs: [{ name: 'url', displayName: 'URL', type: 'STRING', required: true }],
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
        if (path.includes('/connectors')) return respond(200, []);
        if (path.includes('/todos')) return respond(200, []);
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
    { orgId: ACME_ORG_ID, flowId: FLOW_ID },
  );

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('bryce@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });

  await page.evaluate(() => {
    window.history.pushState({}, '', '/flows');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByRole('heading', { name: /^Flows$/i })).toBeVisible({ timeout: 10_000 });

  // Create a new draft-only flow from /flows via Templates catalog → Blank flow → Continue
  await page.getByRole('main').getByRole('button', { name: /new flow/i }).click();
  const createDialog = page.getByRole('dialog');
  await expect(createDialog).toBeVisible();
  // With no platform templates, Blank flow is auto-selected in the catalog.
  await expect(createDialog.getByRole('button', { name: /Blank flow/i })).toHaveAttribute('aria-pressed', 'true');
  await createDialog.getByRole('button', { name: /^Continue$/i }).click();
  await createDialog.getByRole('textbox').first().fill('Lifecycle Flow');
  await createDialog.getByRole('button', { name: /create/i }).click();

  await expect(page).toHaveURL(new RegExp(`/flows/${FLOW_ID}$`), { timeout: 10_000 });
  await expect(page.getByTestId('pill-container')).toContainText(/Draft/i);
  await expect(page.getByTestId('pill-container')).not.toContainText(/Published/i);
  await expect(page.getByTestId('run-button')).toHaveCount(0);

  // Run test on draft sends mode: 'test' and triggeredBy: 'MANUAL_UI'
  await page.getByTestId('test-run-button').click();
  await expect(page.getByTestId('run-finished-pill')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('clear-run-button').click();

  // First publish dialog does NOT say "changes since"
  await page.getByTestId('publish-button').click();
  const publishDialog = page.getByRole('dialog');
  await expect(publishDialog).toBeVisible();
  await expect(publishDialog).toContainText('Publish this flow?');
  await expect(publishDialog).not.toContainText(/changes since/i);
  await publishDialog.getByRole('button', { name: /^Publish$/i }).click();
  await expect(page.getByTestId('pill-container')).toContainText(/Published/i, { timeout: 10_000 });

  // Edit URL for v2, save, and publish v2
  await page.getByText('HTTP Request').first().click();
  const panel = page.getByTestId('node-editor-panel');
  await expect(panel).toBeVisible();
  await panel.getByRole('textbox').first().fill('https://postman-echo.com/post');
  await page.getByTestId('save-button').click();
  await expect(page.getByTestId('pill-version-badge')).toHaveText('v2', { timeout: 10_000 });
  await page.getByTestId('publish-button').click();
  await page.getByRole('dialog').getByRole('button', { name: /^Publish$/i }).click();
  await expect(page.getByTestId('pill-container')).toContainText(/Published/i, { timeout: 10_000 });

  // Undo button is enabled after the v2 edit; reverting to v1 must clear undo history and restore v1 URL.
  await expect(page.getByTestId('canvas-undo-button')).toBeEnabled();
  await page.getByTestId('settings-drawer-trigger').click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('tab', { name: /^History$/i }).click();
  await drawer.getByTestId('version-revert-ver-1').click();
  await page.getByRole('dialog').filter({ hasText: /Revert to v1/i }).getByRole('button', { name: /^Revert$/i }).click();

  await expect(page.getByTestId('pill-version-badge')).toHaveText('v1', { timeout: 10_000 });
  await expect(page.getByTestId('canvas-undo-button')).toBeDisabled();
  await drawer.getByRole('button', { name: /close/i }).click();

  await page.getByText('HTTP Request').first().click();
  await expect(page.getByTestId('node-editor-panel').getByRole('textbox').first()).toHaveValue('https://postman-echo.com/get');

  const reqs = await page.evaluate(() => (window as unknown as { __lifecycleRequests?: Array<{ method: string; path: string; body: Record<string, unknown> }> }).__lifecycleRequests ?? []);
  const testRunReq = reqs.find((r) => r.method === 'POST' && r.path.endsWith('/runs'));
  expect(testRunReq?.body).toMatchObject({ mode: 'test', triggeredBy: 'MANUAL_UI' });
  const publishReqs = reqs.filter((r) => r.method === 'POST' && r.path.endsWith('/publish'));
  expect(publishReqs).toHaveLength(2);
  expect(publishReqs[0]?.body).toMatchObject({ expectedVersionId: 'ver-1' });
  expect(publishReqs[1]?.body).toMatchObject({ expectedVersionId: 'ver-2' });
  const revertReq = reqs.find((r) => r.method === 'POST' && r.path.endsWith('/revert/ver-1'));
  expect(revertReq).toBeDefined();
});
