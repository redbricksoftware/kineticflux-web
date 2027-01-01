import { test, expect } from '@playwright/test';

const ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-run-page-1';
const LOOP_RUN_ID = 'run-loop-200-1';
const STOP_RUN_ID = 'run-stop-live-1';

test('run inspect paginates a 200-item loop in All mode and steps cleanly through iterations', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId, flowId, runId }) => {
      const nodes = [
        { id: 't1', type: 'component', position: { x: 100, y: 180 }, data: { componentId: 'generic.manual_trigger', componentVersion: 1 } },
        { id: 'loop1', type: 'component', position: { x: 360, y: 180 }, data: { componentId: 'core.loop', componentVersion: 1, label: 'Process items' } },
        { id: 'body1', type: 'component', position: { x: 640, y: 180 }, data: { componentId: 'generic.http_request', componentVersion: 10, label: 'Send item' } },
      ];
      const edges = [
        { id: 'e1', source: 't1', sourceHandle: 'out', target: 'loop1', targetHandle: 'items' },
        { id: 'e2', source: 'loop1', sourceHandle: 'item', target: 'body1', targetHandle: 'body' },
      ];
      const vertexResults = [
        { flowRunVertexResultId: 'vr-t1', vertexId: 't1', status: 'BUILT', durationMs: 2, iterationIndex: null, loopVertexId: null, loopIterationPath: null },
        { flowRunVertexResultId: 'vr-loop1', vertexId: 'loop1', status: 'BUILT', durationMs: 1200, iterationIndex: null, loopVertexId: null, loopIterationPath: null },
        ...Array.from({ length: 200 }, (_, i) => ({
          flowRunVertexResultId: `vr-item-${i}`,
          vertexId: 'body1',
          status: 'BUILT',
          durationMs: 5,
          iterationIndex: i,
          iterationTotal: 200,
          loopVertexId: 'loop1',
          loopIterationPath: String(i),
        })),
      ];
      const ver = {
        flowVersionId: 'ver-1',
        flowId,
        versionNumber: 1,
        data: { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } },
        createdAt: '2026-06-01T10:00:00.000Z',
        createdByUserId: '33333333-3333-3333-3333-333333333333',
      };
      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Loop Flow',
        description: '',
        icon: 'Workflow',
        gradient: '0',
        isActive: true,
        basedOnTemplateId: null,
        publishedVersionId: 'ver-1',
        draftVersionId: 'ver-1',
        flowFailureContact: null,
        createdAt: '2026-06-01T10:00:00.000Z',
        updatedAt: '2026-06-01T10:00:00.000Z',
        draftVersion: ver,
        publishedVersion: ver,
      };
      const manifests = [
        { componentId: 'generic.manual_trigger', vendor: 'generic', name: 'manual_trigger', displayName: 'Manual', icon: 'Play', category: 'TRIGGER', kind: 'TRIGGER', version: 1, changelog: [], inputs: [], outputs: [{ name: 'out', displayName: 'Out', type: 'HANDLE', handleType: 'json' }] },
        { componentId: 'core.loop', vendor: 'core', name: 'loop', displayName: 'Loop', icon: 'Repeat', category: 'LOGIC', kind: 'LOOP', version: 1, changelog: [], inputs: [{ name: 'items', displayName: 'Items', type: 'HANDLE', accepts: ['json'] }], outputs: [{ name: 'item', displayName: 'Item', type: 'HANDLE', handleType: 'json' }] },
        { componentId: 'generic.http_request', vendor: 'generic_http', vendorDisplayName: 'HTTP', name: 'http_request', displayName: 'HTTP Request', icon: 'Globe', category: 'CONNECTOR', kind: 'ACTION', version: 10, changelog: [], inputs: [{ name: 'body', displayName: 'Body', type: 'HANDLE', accepts: ['json'] }], outputs: [{ name: 'body', displayName: 'Body', type: 'HANDLE', handleType: 'json' }] },
      ];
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
          const token = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: '33333333-3333-3333-3333-333333333333', username: 'bryce@acme.com', iat: now, exp: now + 900, tokenVersion: 0, userPermissions: [{ organizationId: orgId, permissions: perms }] })}.${b64u('mock-sig')}`;
          return respond(200, { accessToken: token, user: { userId: '33333333-3333-3333-3333-333333333333', emailOrUserName: 'bryce@acme.com', name: 'Bryce Deneen', preferredLanguage: 'en', preferredTheme: 'light', isAccountActive: true, mustChangePassword: false } });
        }
        if (path === '/auth/useraccess') return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
        if (path === '/organizations') return respond(200, [{ organizationId: orgId, name: 'Acme Corp', slug: 'acme' }]);
        if (path === `/organizations/${orgId}`) return respond(200, { organizationId: orgId, name: 'Acme Corp', slug: 'acme' });
        if (path === `/organizations/${orgId}/flows` && method === 'GET') return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}/versions/ver-1`) return respond(200, ver);
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) return respond(200, { items: [ver], hasMore: false });
        if (path === `/organizations/${orgId}/runs/${runId}` && method === 'GET') {
          return respond(200, {
            flowRunId: runId,
            flowId,
            flowVersionId: 'ver-1',
            organizationId: orgId,
            status: 'SUCCEEDED',
            triggeredBy: 'MANUAL_UI',
            startedAt: '2026-06-01T10:00:00.000Z',
            finishedAt: '2026-06-01T10:00:02.000Z',
            flowSnapshot: { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } },
            rerunOptions: { rerunnable: true, fromStart: true, fromVertex: false },
          });
        }
        if (path === `/organizations/${orgId}/runs/${runId}/vertex-results`) return respond(200, vertexResults);
        if (path === `/organizations/${orgId}/runs/${runId}/chain`) return respond(200, []);
        if (path === `/organizations/${orgId}/runs/${runId}/artifacts`) return respond(200, []);
        if (path === `/organizations/${orgId}/runs/${runId}/diagnoses`) return respond(200, []);
        if (path.includes('/components') && !path.includes('component-drift')) return respond(200, manifests);
        if (path.includes('/consent/pending')) return respond(200, []);
        if (path.includes('/notifications/unread-count')) return respond(200, { count: 0 });
        if (path.includes('/notifications')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/dashboard/kpis')) {
          const zero = { current: 0, previous: 0, deltaPct: 0, deltaDirection: 'FLAT' };
          return respond(200, { activeConnectors: zero, eventsPerMin: zero, errorRatePct: zero, avgLatencyMs: zero, slaCompliancePct: zero });
        }
        if (path.includes('/dashboard/')) return respond(200, []);
        if (path.includes('/diagnoses')) return respond(200, []);
        if (path.includes('/flow-drift-summary')) return respond(200, { items: [] });
        return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
      };
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (rawUrl.includes('/notifications/stream')) {
          return new Response(new ReadableStream({ start(c) { init?.signal?.addEventListener('abort', () => { try { c.close(); } catch { /* closed */ } }, { once: true }); } }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        return origFetch(input, init);
      };
    },
    { orgId: ORG_ID, flowId: FLOW_ID, runId: LOOP_RUN_ID },
  );

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('bryce@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });

  await page.evaluate(({ orgId, runId }) => {
    window.history.pushState({}, '', `/organizations/${orgId}/runs/${runId}/inspect`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, { orgId: ORG_ID, runId: LOOP_RUN_ID });

  const loopCard = page.getByRole('button', { name: /Process items/i });
  await expect(loopCard).toBeVisible({ timeout: 15_000 });
  await loopCard.click();

  const drawer = page.getByRole('complementary', { name: /Process items/i });
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: /^All$/i }).click();

  const pagination = drawer.getByTestId('iteration-pagination');
  await expect(pagination).toBeVisible();
  await expect(pagination).toContainText('1–25 / 200');
  await expect(pagination.getByRole('button', { name: /previous page/i })).toBeDisabled();

  await pagination.getByRole('button', { name: /next page/i }).click();
  await expect(pagination).toContainText('26–50 / 200');
  await expect(pagination.getByRole('button', { name: /previous page/i })).toBeEnabled();
});

test('run inspect Stop button enters Cancelling state immediately and polling transitions to Cancelled', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId, flowId, runId }) => {
      let runStatus = 'RUNNING';
      const cancelRequests: string[] = [];
      (window as unknown as { __cancelRequests?: string[] }).__cancelRequests = cancelRequests;

      const ver = {
        flowVersionId: 'ver-1',
        flowId,
        versionNumber: 1,
        data: {
          nodes: [{ id: 't1', type: 'component', position: { x: 140, y: 180 }, data: { componentId: 'generic.manual_trigger', componentVersion: 1 } }],
          edges: [],
          viewport: { x: 0, y: 0, zoom: 1 },
        },
        createdAt: '2026-06-01T10:00:00.000Z',
        createdByUserId: '33333333-3333-3333-3333-333333333333',
      };
      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Long Run Flow',
        description: '',
        icon: 'Workflow',
        gradient: '0',
        isActive: true,
        basedOnTemplateId: null,
        publishedVersionId: 'ver-1',
        draftVersionId: 'ver-1',
        flowFailureContact: null,
        createdAt: '2026-06-01T10:00:00.000Z',
        updatedAt: '2026-06-01T10:00:00.000Z',
        draftVersion: ver,
        publishedVersion: ver,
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
          const token = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: '33333333-3333-3333-3333-333333333333', username: 'bryce@acme.com', iat: now, exp: now + 900, tokenVersion: 0, userPermissions: [{ organizationId: orgId, permissions: perms }] })}.${b64u('mock-sig')}`;
          return respond(200, { accessToken: token, user: { userId: '33333333-3333-3333-3333-333333333333', emailOrUserName: 'bryce@acme.com', name: 'Bryce Deneen', preferredLanguage: 'en', preferredTheme: 'light', isAccountActive: true, mustChangePassword: false } });
        }
        if (path === '/auth/useraccess') return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
        if (path === '/organizations') return respond(200, [{ organizationId: orgId, name: 'Acme Corp', slug: 'acme' }]);
        if (path === `/organizations/${orgId}`) return respond(200, { organizationId: orgId, name: 'Acme Corp', slug: 'acme' });
        if (path === `/organizations/${orgId}/flows` && method === 'GET') return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}/versions/ver-1`) return respond(200, ver);
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) return respond(200, { items: [ver], hasMore: false });
        if (path === `/organizations/${orgId}/runs/${runId}/cancel` && method === 'POST') {
          cancelRequests.push(path);
          runStatus = 'CANCELLED';
          return respond(200, { flowRunId: runId, status: 'CANCELLED' });
        }
        if (path === `/organizations/${orgId}/runs/${runId}` && method === 'GET') {
          return respond(200, {
            flowRunId: runId,
            flowId,
            flowVersionId: 'ver-1',
            organizationId: orgId,
            status: runStatus,
            triggeredBy: 'MANUAL_UI',
            startedAt: '2026-06-01T10:00:00.000Z',
            finishedAt: runStatus === 'CANCELLED' ? '2026-06-01T10:00:02.000Z' : null,
            rerunOptions: { rerunnable: runStatus === 'CANCELLED', fromStart: true, fromVertex: false },
          });
        }
        if (path === `/organizations/${orgId}/runs/${runId}/vertex-results`) {
          return respond(200, [{ flowRunVertexResultId: 'vr-t1', vertexId: 't1', status: runStatus === 'CANCELLED' ? 'CANCELLED' : 'BUILDING', durationMs: 20 }]);
        }
        if (path === `/organizations/${orgId}/runs/${runId}/chain`) return respond(200, []);
        if (path === `/organizations/${orgId}/runs/${runId}/artifacts`) return respond(200, []);
        if (path === `/organizations/${orgId}/runs/${runId}/diagnoses`) return respond(200, []);
        if (path.includes('/components') && !path.includes('component-drift')) {
          return respond(200, [{ componentId: 'generic.manual_trigger', vendor: 'generic', name: 'manual_trigger', displayName: 'Manual', icon: 'Play', category: 'TRIGGER', kind: 'TRIGGER', version: 1, changelog: [], inputs: [], outputs: [] }]);
        }
        if (path.includes('/consent/pending')) return respond(200, []);
        if (path.includes('/notifications/unread-count')) return respond(200, { count: 0 });
        if (path.includes('/notifications')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/dashboard/kpis')) {
          const zero = { current: 0, previous: 0, deltaPct: 0, deltaDirection: 'FLAT' };
          return respond(200, { activeConnectors: zero, eventsPerMin: zero, errorRatePct: zero, avgLatencyMs: zero, slaCompliancePct: zero });
        }
        if (path.includes('/dashboard/')) return respond(200, []);
        if (path.includes('/diagnoses')) return respond(200, []);
        if (path.includes('/flow-drift-summary')) return respond(200, { items: [] });
        return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
      };
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (rawUrl.includes('/notifications/stream')) {
          return new Response(new ReadableStream({ start(c) { init?.signal?.addEventListener('abort', () => { try { c.close(); } catch { /* closed */ } }, { once: true }); } }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        return origFetch(input, init);
      };
    },
    { orgId: ORG_ID, flowId: FLOW_ID, runId: STOP_RUN_ID },
  );

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('bryce@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });

  await page.evaluate(({ orgId, runId }) => {
    window.history.pushState({}, '', `/organizations/${orgId}/runs/${runId}/inspect`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, { orgId: ORG_ID, runId: STOP_RUN_ID });

  const stopButton = page.getByTestId('inspect-stop-button');
  await expect(stopButton).toBeVisible({ timeout: 15_000 });
  await expect(stopButton).toHaveText(/Stop/i);

  await stopButton.click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __cancelRequests?: string[] }).__cancelRequests ?? []))
    .toEqual([`/organizations/${ORG_ID}/runs/${STOP_RUN_ID}/cancel`]);

  await expect(page.getByText(/^Cancelled$/i).first()).toBeVisible({ timeout: 10_000 });
  await expect(stopButton).toBeHidden();
});
