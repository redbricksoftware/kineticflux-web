import { test, expect } from '@playwright/test';

const ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-mapper-lists-1';

test('data mapper maps array item fields and whole objects, supports undo, and saves exact mappings payload', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId, flowId }) => {
      const initialNodes = [
        {
          id: 'wh1',
          type: 'component',
          position: { x: 120, y: 180 },
          data: { componentId: 'generic.webhook_trigger', componentVersion: 1 },
        },
        {
          id: 'dm1',
          type: 'component',
          position: { x: 460, y: 180 },
          data: {
            componentId: 'core.data-mapper',
            componentVersion: 1,
            config: {
              mode: 'manual',
              source: {
                kind: 'sample',
                data: {
                  items: [{ sku: 'SKU-1', qty: 2 }],
                  customer: { name: 'Ada', tier: 'gold' },
                  total: 42,
                },
                inferred: {
                  kind: 'object',
                  optional: false,
                  fields: {
                    items: {
                      kind: 'array',
                      optional: false,
                      element: {
                        kind: 'object',
                        optional: false,
                        fields: {
                          sku: { kind: 'scalar', scalarType: 'string', optional: false },
                          qty: { kind: 'scalar', scalarType: 'number', optional: false },
                        },
                      },
                    },
                    customer: {
                      kind: 'object',
                      optional: false,
                      fields: {
                        name: { kind: 'scalar', scalarType: 'string', optional: false },
                        tier: { kind: 'scalar', scalarType: 'string', optional: false },
                      },
                    },
                    total: { kind: 'scalar', scalarType: 'number', optional: false },
                  },
                },
              },
              target: {
                kind: 'manual',
                inferred: {
                  kind: 'object',
                  optional: false,
                  fields: {
                    firstSku: { kind: 'scalar', scalarType: 'string', optional: false },
                    customerCopy: { kind: 'object', optional: false, fields: {} },
                  },
                },
              },
              mappings: [],
              dynamicFields: [],
              outputMode: 'single',
              errorMode: 'fail',
              cacheMode: 'always',
            },
          },
        },
      ];
      const initialEdges = [{ id: 'e1', source: 'wh1', sourceHandle: 'body', target: 'dm1', targetHandle: 'source' }];

      const savedPatches: Array<{ data?: { nodes?: Array<{ id: string; data?: { config?: { mappings?: Array<{ sourcePath: string; targetPath: string }> } } }> } }> = [];
      (window as unknown as { __mapperPatches?: typeof savedPatches }).__mapperPatches = savedPatches;

      let flow = {
        flowId,
        organizationId: orgId,
        name: 'Mapper Flow',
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
        draftVersion: {
          flowVersionId: 'ver-1',
          flowId,
          versionNumber: 1,
          data: { nodes: initialNodes, edges: initialEdges, viewport: { x: 0, y: 0, zoom: 1 } },
          createdAt: '2026-06-01T10:00:00.000Z',
          createdByUserId: '33333333-3333-3333-3333-333333333333',
        },
        publishedVersion: null,
      };

      const manifests = [
        {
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
          inputs: [],
          outputs: [{ name: 'body', displayName: 'Body', type: 'HANDLE', handleType: 'json' }],
        },
        {
          componentId: 'core.data-mapper',
          vendor: 'core',
          name: 'data-mapper',
          displayName: 'Data Mapper',
          description: 'Maps fields',
          icon: 'Shuffle',
          category: 'LOGIC',
          kind: 'ACTION',
          version: 1,
          changelog: [],
          inputs: [
            { name: 'source', displayName: 'Source', type: 'HANDLE', accepts: ['json'] },
            { name: 'config', displayName: 'Config', type: 'DATA_MAPPER_CONFIG', required: true },
          ],
          outputs: [{ name: 'result', displayName: 'Result', type: 'HANDLE', handleType: 'json' }],
        },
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
        const parsedBody =
          typeof body === 'string' && body.length > 0
            ? (() => {
                try {
                  return JSON.parse(body) as (typeof savedPatches)[number];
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
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'PATCH') {
          if (parsedBody) savedPatches.push(parsedBody);
          if (parsedBody?.data) {
            flow = {
              ...flow,
              draftVersionId: 'ver-2',
              draftVersion: { ...flow.draftVersion, flowVersionId: 'ver-2', versionNumber: 2, data: parsedBody.data as typeof flow.draftVersion.data },
            };
          }
          return respond(200, flow);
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
    { orgId: ORG_ID, flowId: FLOW_ID },
  );

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('bryce@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });

  await page.evaluate((id) => {
    window.history.pushState({}, '', `/flows/${id}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, FLOW_ID);
  await expect(page.getByTestId('open-data-mapper')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('open-data-mapper').click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('toolbar-preview-toggle').click();
  const preview = dialog.locator('pre').last();

  // Map array item field $.items[0].sku → $.firstSku
  await dialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.items[0].sku"]').press('Enter');
  await dialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.firstSku"]').press('Enter');
  await expect(preview).toContainText('"firstSku": "SKU-1"');

  // Replace $.firstSku with $.total, then Undo restores $.items[0].sku
  await dialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.total"]').press('Enter');
  await dialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.firstSku"]').press('Enter');
  await expect(preview).toContainText('"firstSku": 42');
  await dialog.getByTestId('mapper-undo').click();
  await expect(preview).toContainText('"firstSku": "SKU-1"');
  await expect(preview).not.toContainText('"firstSku": 42');

  // Map whole object $.customer → $.customerCopy
  await dialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.customer"]').press('Enter');
  await dialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.customerCopy"]').press('Enter');
  await expect(preview).toContainText('"name": "Ada"');
  await expect(preview).toContainText('"tier": "gold"');

  await dialog.getByTestId('modal-save').click();
  await expect(dialog).toBeHidden();
  await page.getByTestId('save-button').click();

  await expect
    .poll(() =>
      page.evaluate(() => {
        const patches = (window as unknown as { __mapperPatches?: Array<{ data?: { nodes?: Array<{ id: string; data?: { config?: { mappings?: Array<{ sourcePath: string; targetPath: string }> } } }> } }> }).__mapperPatches ?? [];
        const dm = patches[0]?.data?.nodes?.find((n) => n.id === 'dm1');
        return (dm?.data?.config?.mappings ?? []).map((m) => ({ sourcePath: m.sourcePath, targetPath: m.targetPath }));
      }),
    )
    .toEqual([
      { sourcePath: '$.items[0].sku', targetPath: '$.firstSku' },
      { sourcePath: '$.customer', targetPath: '$.customerCopy' },
    ]);
});
