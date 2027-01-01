import { test, expect } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-delay-step';

test('Delay step preserves decimal typing and keeps unit synced between canvas and panel', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });

  await page.addInitScript(
    ({ orgId, flowId }) => {
      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Delay Step Verification Flow',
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
        proServiceQuoteActive: false,
        isEphemeralTestRun: false,
        draftVersion: {
          flowVersionId: 'ver-1',
          flowId,
          versionNumber: 1,
          data: {
            nodes: [
              {
                id: 'n1',
                type: 'component',
                position: { x: 140, y: 140 },
                data: { componentId: 'core.delay', componentVersion: 4, mode: 'duration', durationMs: 90_000 },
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
          data: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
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

        const ownerPermissions = [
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
            userPermissions: [{ organizationId: orgId, permissions: ownerPermissions }],
          })}.${b64u('mock-signature-not-cryptographic')}`;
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
          return respond(200, {
            userPermissions: [{ organizationId: orgId, permissions: ownerPermissions }],
          });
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
          const savedPayloads = ((window as unknown as { __delaySavedPayloads?: unknown[] }).__delaySavedPayloads ??= []);
          savedPayloads.push(parsedBody);
          if (parsedBody.data) {
            flow.draftVersion = { ...flow.draftVersion, data: parsedBody.data };
          }
          return respond(200, flow);
        }
        if (path === `/organizations/${orgId}/runs`) return respond(200, []);
        if (path.includes('/consent/pending')) return respond(200, []);
        if (path.includes('/notifications/unread-count')) return respond(200, { count: 0 });
        if (path.includes('/notifications')) return respond(200, { items: [], nextCursor: null });
        if (path === `/organizations/${orgId}/dashboard/kpis`) {
          const zero = { current: 0, previous: 0, deltaPct: 0, deltaDirection: 'FLAT' };
          return respond(200, {
            activeConnectors: zero,
            eventsPerMin: zero,
            errorRatePct: zero,
            avgLatencyMs: zero,
            slaCompliancePct: zero,
          });
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) {
          return respond(200, {
            items: [{ flowVersionId: 'ver-1', flowId, versionNumber: 1, createdAt: '2026-06-01T00:00:00.000Z', createdByUserId: '33333333-3333-3333-3333-333333333333' }],
            hasMore: false,
          });
        }
        if (path === `/organizations/${orgId}/components` || path === '/admin/components') {
          return respond(200, [
            {
              componentId: 'core.delay',
              vendor: 'core',
              name: 'delay',
              displayName: 'Delay',
              description: 'Pause flow execution for a fixed duration or until a timestamp. Hard cap: 15 minutes.',
              icon: 'clock',
              category: 'LOGIC',
              kind: 'ACTION',
              version: 4,
              changelog: [],
              inputs: [
                { displayName: 'Mode', name: 'mode', options: ['duration', 'until'], required: false, type: 'DROPDOWN', value: 'duration' },
                { displayName: 'Duration (ms)', name: 'durationMs', required: false, type: 'INTEGER' },
                { displayName: 'Until (ISO timestamp)', name: 'untilIso', required: false, type: 'STRING' },
                { displayName: 'Passthrough', name: 'passthrough', required: false, type: 'DATA' },
              ],
              outputs: [],
            },
          ]);
        }
        if (path.includes('/component-drift')) return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
        if (path.includes('/interface')) return respond(422, { message: 'Not callable' });
        if (path.includes('/todos')) return respond(200, []);
        if (path.includes('/triggers')) return respond(200, []);
        if (path.includes('/diagnoses')) return respond(200, []);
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
        if (pathname.endsWith('/notifications/stream')) {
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
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });

  await page.evaluate(
    (targetUrl) => {
      window.history.pushState({}, '', targetUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
    `/flows/${FLOW_ID}`,
  );

  const node = page.locator('.react-flow__node').first();
  await expect(node).toBeVisible({ timeout: 10_000 });
  // Click the header strip rather than the node center so we never hit inner inputs/selects.
  await node.locator('header').click();

  const panel = page.locator('aside');
  await expect(panel).toBeVisible({ timeout: 5_000 });

  const cardValue = node.getByTestId('delay-duration-value');
  const cardUnit = node.getByTestId('delay-duration-unit');
  const panelValue = panel.getByTestId('delay-duration-value');
  const panelUnit = panel.getByTestId('delay-duration-unit');

  await expect(cardValue).toHaveValue('90');
  await expect(cardUnit).toHaveValue('seconds');
  await expect(panelValue).toHaveValue('90');
  await expect(panelUnit).toHaveValue('seconds');

  for (const typed of ['1.5', '0.05', '1.05']) {
    await cardValue.click();
    await cardValue.fill('');
    await cardValue.pressSequentially(typed);
    await expect(cardValue).toHaveValue(typed);
  }

  await cardValue.fill('20');
  await cardUnit.selectOption('minutes');
  await expect(cardValue).toHaveValue('20');
  await expect(cardUnit).toHaveValue('minutes');
  await expect(panelValue).toHaveValue('20');
  await expect(panelUnit).toHaveValue('minutes');
  await expect(panel.getByRole('alert')).toHaveText(/cannot exceed 15 minutes/i);

  await node.getByTestId('delay-mode').selectOption('until');
  await expect(node.getByTestId('delay-duration-value')).toHaveCount(0);
  await expect(panel.getByTestId('delay-duration-value')).toHaveCount(0);
  await expect(node.getByTestId('delay-until-input')).toBeVisible();
  await expect(panel.getByTestId('delay-until-input')).toBeVisible();

  await node.getByTestId('delay-mode').selectOption('duration');
  await panel.getByTestId('delay-duration-value').fill('1.5');
  await panel.getByTestId('delay-duration-unit').selectOption('minutes');
  await page.getByTestId('save-button').click();

  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __delaySavedPayloads?: Array<{ data?: { nodes?: Array<{ data?: Record<string, unknown> }> } }> }).__delaySavedPayloads?.length ?? 0),
    )
    .toBe(1);
  const savedNodeData = await page.evaluate(() => {
    const payloads = (window as unknown as { __delaySavedPayloads?: Array<{ data?: { nodes?: Array<{ data?: Record<string, unknown> }> } }> }).__delaySavedPayloads ?? [];
    return payloads[0]?.data?.nodes?.[0]?.data;
  });
  expect(savedNodeData?.mode).toBe('duration');
  expect(savedNodeData?.durationMs).toBe(90_000);
});
