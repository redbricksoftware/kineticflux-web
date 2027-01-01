import { test, expect } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-upgrade-1';

test('Update all clears outdated step in dialog on the real controlled canvas', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId, flowId }) => {
      const upgradeRequests: Array<{ nodeIds?: string[]; versions: Array<number | undefined> }> = [];
      (window as unknown as Record<string, unknown>)['__upgradeRequests'] = upgradeRequests;

      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Component Update Verification Flow',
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
                position: { x: 180, y: 180 },
                data: {
                  componentId: 'generic.http_request',
                  componentVersion: 9,
                  url: 'https://postman-echo.com/post',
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
                position: { x: 180, y: 180 },
                data: {
                  componentId: 'generic.http_request',
                  componentVersion: 9,
                  url: 'https://postman-echo.com/post',
                },
              },
            ],
            edges: [],
            viewport: { x: 0, y: 0, zoom: 1 },
          },
          createdAt: '2026-06-01T00:00:00.000Z',
        },
      };

      const driftReport = {
        draft: {
          flowVersionId: 'ver-1',
          computedAt: '2026-06-01T00:00:00.000Z',
          drift: [
            {
              vertexId: 'n1',
              componentId: 'generic.http_request',
              stampedVersion: 9,
              liveVersion: 10,
              hasBreaking: false,
              entries: [],
            },
          ],
        },
        published: {
          flowVersionId: 'ver-1',
          computedAt: '2026-06-01T00:00:00.000Z',
          drift: [
            {
              vertexId: 'n1',
              componentId: 'generic.http_request',
              stampedVersion: 9,
              liveVersion: 10,
              hasBreaking: false,
              entries: [],
            },
          ],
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
        if (path === `/organizations/${orgId}/flows`) return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) {
          return respond(200, {
            items: [{ flowVersionId: 'ver-1', flowId, versionNumber: 1, createdAt: '2026-06-01T00:00:00.000Z' }],
            hasMore: false,
          });
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/component-drift`) {
          return respond(200, driftReport);
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/component-upgrade` && method === 'POST') {
          const reqBody = typeof body === 'string' && body ? JSON.parse(body) : {};
          const nodes = (reqBody.graph?.nodes ?? []) as Array<{ id: string; data: Record<string, unknown> }>;
          upgradeRequests.push({
            nodeIds: reqBody.nodeIds,
            versions: nodes.map((n) => n.data['componentVersion'] as number | undefined),
          });
          const target = nodes.find((n) => n.id === 'n1');
          const currentVersion = target?.data['componentVersion'];
          if (currentVersion === 10) {
            return respond(200, { graph: reqBody.graph, steps: [] });
          }
          const nextNodes = nodes.map((n) =>
            n.id === 'n1' ? { ...n, data: { ...n.data, componentVersion: 10 } } : n,
          );
          return respond(200, {
            graph: { ...reqBody.graph, nodes: nextNodes },
            steps: [
              {
                nodeId: 'n1',
                componentId: 'generic.http_request',
                from: 9,
                to: 10,
                status: 'upgraded',
                changes: [],
                questions: [],
                outputs: [],
                paths: [],
                faults: [],
                entries: [],
              },
            ],
          });
        }
        if (path === `/organizations/${orgId}/connector-instances`) return respond(200, []);
        if (path === `/organizations/${orgId}/connectors/catalog`) return respond(200, []);
        if (path.includes('/components') && !path.includes('component-drift') && !path.includes('component-upgrade')) {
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

  await expect(page.getByTestId('update-components-button')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('update-components-button').click();

  const dialog = page.getByRole('dialog', { name: /update components/i });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('v9 → v10');

  await dialog.getByRole('button', { name: /^(Upgrade|Update) all$/i }).click();
  await expect(dialog).not.toContainText('v9 → v10', { timeout: 5_000 });
  await expect(dialog).toContainText(/Updated\. Save and publish to use it\./i);

  // Confirm only 1 preview request ran after the mutation (no duplicate refetch)
  const afterUpdateReqs = await page.evaluate(
    () => (window as unknown as { __upgradeRequests: Array<{ nodeIds?: string[]; versions: Array<number | undefined> }> }).__upgradeRequests,
  );
  expect(afterUpdateReqs.map((r) => ({ hasIds: Boolean(r.nodeIds), v: r.versions[0] }))).toEqual([
    { hasIds: false, v: 9 },
    { hasIds: true, v: 9 },
    { hasIds: false, v: 10 },
  ]);

  // Undo last update restores v9 -> v10 immediately in the dialog
  await dialog.getByRole('button', { name: /Undo last update/i }).click();
  await expect(dialog).toContainText('v9 → v10', { timeout: 5_000 });
  await expect(dialog.getByRole('button', { name: /Undo last update/i })).toHaveCount(0);

  // Re-apply update, close with Done, verify dirty + canvas Undo restores v9
  await dialog.getByRole('button', { name: /^(Upgrade|Update) all$/i }).click();
  await expect(dialog).toContainText(/Updated\. Save and publish to use it\./i, { timeout: 5_000 });
  await dialog.getByRole('button', { name: /^Done$/i }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('save-button')).toBeVisible();
  await expect(page.getByTestId('canvas-undo-button')).toBeEnabled();

  await page.getByTestId('canvas-undo-button').click();
  await page.getByTestId('update-components-button').click();
  const reopened = page.getByRole('dialog', { name: /update components/i });
  await expect(reopened).toContainText('v9 → v10', { timeout: 5_000 });
});

test('Running (published) section disappears when published flow has no drift', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId, flowId }) => {
      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Draft Only Drift Flow',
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
                  componentVersion: 9,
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

      const driftReport = {
        draft: {
          flowVersionId: 'ver-1',
          computedAt: '2026-06-01T00:00:00.000Z',
          drift: [
            {
              vertexId: 'n1',
              componentId: 'generic.http_request',
              stampedVersion: 9,
              liveVersion: 10,
              hasBreaking: false,
              entries: [],
            },
          ],
        },
        published: {
          flowVersionId: null,
          computedAt: '2026-06-01T00:00:00.000Z',
          drift: [],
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
        if (path === `/organizations/${orgId}/flows`) return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) {
          return respond(200, {
            items: [{ flowVersionId: 'ver-1', flowId, versionNumber: 1, createdAt: '2026-06-01T00:00:00.000Z' }],
            hasMore: false,
          });
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/component-drift`) return respond(200, driftReport);
        if (path === `/organizations/${orgId}/flows/${flowId}/component-upgrade` && method === 'POST') {
          const reqBody = typeof body === 'string' && body ? JSON.parse(body) : {};
          return respond(200, {
            graph: reqBody.graph,
            steps: [
              {
                nodeId: 'n1',
                componentId: 'generic.http_request',
                from: 9,
                to: 10,
                status: 'upgraded',
                changes: [],
                questions: [],
                outputs: [],
                paths: [],
                faults: [],
                entries: [],
              },
            ],
          });
        }
        if (path === `/organizations/${orgId}/connector-instances`) return respond(200, []);
        if (path === `/organizations/${orgId}/connectors/catalog`) return respond(200, []);
        if (path.includes('/components') && !path.includes('component-drift') && !path.includes('component-upgrade')) {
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

  await page.getByTestId('update-components-button').click();
  const dialog = page.getByRole('dialog', { name: /update components/i });
  await expect(dialog).toContainText('v9 → v10', { timeout: 5_000 });
  await expect(dialog).not.toContainText(/Running \(published\)/i);
});
