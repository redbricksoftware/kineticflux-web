import { test, expect } from '@playwright/test';

const ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

test('secrets page shows platform badge and purpose, creates masked secret, and explains 409 delete refusal inside dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId }) => {
      const secrets = [
        {
          secretRefId: 'sec-plat-1',
          organizationId: orgId,
          name: 'webhook-signing-11111111-2222-3333-4444-555555555555',
          kind: 'WEBHOOK_SECRET',
          bindable: false,
          createdAt: '2026-06-01T10:00:00.000Z',
        },
        {
          secretRefId: 'sec-user-1',
          organizationId: orgId,
          name: 'CRM_API_KEY',
          kind: 'API_KEY',
          bindable: true,
          createdAt: '2026-06-01T10:00:00.000Z',
        },
      ];
      const posts: Array<Record<string, unknown>> = [];
      (window as unknown as { __secretPosts?: typeof posts }).__secretPosts = posts;

      const perms = [
        'ORGANIZATION_READ',
        'ORGANIZATION_UPDATE',
        'FLOW_READ',
        'SECRET_READ',
        'SECRET_MANAGE',
        'CONNECTOR_MANAGE',
        'ORG_DEPENDENCY_GRAPH_ADMIN',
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
          const token = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: '33333333-3333-3333-3333-333333333333', username: 'bryce@acme.com', iat: now, exp: now + 900, tokenVersion: 0, userPermissions: [{ organizationId: orgId, permissions: perms }] })}.${b64u('mock-sig')}`;
          return respond(200, { accessToken: token, user: { userId: '33333333-3333-3333-3333-333333333333', emailOrUserName: 'bryce@acme.com', name: 'Bryce Deneen', preferredLanguage: 'en', preferredTheme: 'light', isAccountActive: true, mustChangePassword: false } });
        }
        if (path === '/auth/useraccess') return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
        if (path === '/organizations') return respond(200, [{ organizationId: orgId, name: 'Acme Corp', slug: 'acme' }]);
        if (path === `/organizations/${orgId}`) return respond(200, { organizationId: orgId, name: 'Acme Corp', slug: 'acme' });
        if (path === `/organizations/${orgId}/secret-refs` && method === 'GET') return respond(200, secrets);
        if (path === `/organizations/${orgId}/secret-refs` && method === 'POST') {
          if (parsedBody) posts.push(parsedBody);
          const created = {
            secretRefId: 'sec-new-1',
            organizationId: orgId,
            name: String(parsedBody?.name ?? ''),
            kind: String(parsedBody?.kind ?? 'API_KEY'),
            bindable: true,
            createdAt: '2026-06-02T10:00:00.000Z',
          };
          secrets.push(created);
          return respond(201, created);
        }
        if (path.includes('/dependents')) return respond(200, []);
        if (path === `/organizations/${orgId}/secret-refs/sec-user-1` && method === 'DELETE') {
          return respond(409, {
            code: 'DEPENDENT_FLOWS_EXIST',
            dependentFlows: [{ flowId: 'flow-billing-1', vertexId: 'v1', componentName: 'HTTP Request', inputName: 'apiKey' }],
          });
        }
        if (path.includes('/flows')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/consent/pending')) return respond(200, []);
        if (path.includes('/notifications/unread-count')) return respond(200, { count: 0 });
        if (path.includes('/notifications')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/dashboard/kpis')) {
          const zero = { current: 0, previous: 0, deltaPct: 0, deltaDirection: 'FLAT' };
          return respond(200, { activeConnectors: zero, eventsPerMin: zero, errorRatePct: zero, avgLatencyMs: zero, slaCompliancePct: zero });
        }
        if (path.includes('/dashboard/')) return respond(200, []);
        if (path.includes('/diagnoses')) return respond(200, []);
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
    { orgId: ORG_ID },
  );

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('bryce@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });

  await page.evaluate(() => {
    window.history.pushState({}, '', '/secrets');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByRole('heading', { name: /Secrets/i })).toBeVisible({ timeout: 10_000 });

  // Platform-created secret shows its badge and purpose in plain words.
  const platformRow = page.locator('tbody tr').filter({ hasText: 'webhook-signing-11111111-2222-3333-4444-555555555555' });
  await expect(platformRow).toContainText(/Platform/i);
  await expect(platformRow).toContainText(/Signing key for a flow webhook trigger/i);

  // Create a new secret — raw value is sent in POST and never echoed in the table.
  await page.getByRole('button', { name: /new secret/i }).click();
  const addDialog = page.getByRole('dialog');
  await addDialog.getByLabel(/^Name$/i).fill('STRIPE_KEY');
  await addDialog.getByLabel(/^Value$/i).fill('sk_test_never_show_in_dom');
  await addDialog.getByRole('button', { name: /^Save$/i }).click();
  await expect(addDialog).toBeHidden();

  const newRow = page.locator('tbody tr').filter({ hasText: 'STRIPE_KEY' });
  await expect(newRow).toBeVisible();
  await expect(newRow).toContainText('••••••••');
  await expect(page.locator('body')).not.toContainText('sk_test_never_show_in_dom');

  const posts = await page.evaluate(() => (window as unknown as { __secretPosts?: Array<Record<string, unknown>> }).__secretPosts ?? []);
  expect(posts[0]).toMatchObject({ name: 'STRIPE_KEY', value: 'sk_test_never_show_in_dom' });

  // Attempting to delete an in-use secret returning 409 DEPENDENT_FLOWS_EXIST keeps refusal inside dialog.
  await page.getByRole('button', { name: /Delete CRM_API_KEY/i }).click();
  const deleteDialog = page.getByRole('dialog');
  await expect(deleteDialog).toBeVisible();
  await deleteDialog.getByRole('button', { name: /^Delete$/i }).click();

  await expect(deleteDialog).toBeVisible();
  await expect(deleteDialog).toContainText('HTTP Request');
  await expect(deleteDialog).not.toContainText(/disable it/i);
});

test('connections page creates a connection and explains 409 in-use refusal inside delete dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.addInitScript(
    ({ orgId }) => {
      const catalog = [
        {
          connectorId: 'conn-http',
          vendor: 'generic_http',
          displayName: 'HTTP',
          category: 'OTHER',
          status: 'GA',
          authType: 'API_KEY',
          authTypes: ['API_KEY'],
          credentialSchemas: {
            API_KEY: {
              fields: [{ name: 'apiKey', displayName: 'API key', type: 'SECRET', required: true }],
            },
          },
        },
      ];
      const instances = [
        {
          connectorInstanceId: 'inst-in-use-1',
          organizationId: orgId,
          connectorId: 'conn-http',
          connectorVendor: 'generic_http',
          connectorDisplayName: 'HTTP',
          connectorStatus: 'GA',
          name: 'Prod HTTP',
          authType: 'API_KEY',
          enabled: true,
          secretRefId: 'sec-1',
          metadata: {},
          lastUsedAt: null,
        },
      ];
      const posts: Array<Record<string, unknown>> = [];
      (window as unknown as { __connPosts?: typeof posts }).__connPosts = posts;

      const perms = [
        'ORGANIZATION_READ',
        'ORGANIZATION_UPDATE',
        'FLOW_READ',
        'CONNECTOR_MANAGE',
        'ORG_DEPENDENCY_GRAPH_ADMIN',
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
          const token = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: '33333333-3333-3333-3333-333333333333', username: 'bryce@acme.com', iat: now, exp: now + 900, tokenVersion: 0, userPermissions: [{ organizationId: orgId, permissions: perms }] })}.${b64u('mock-sig')}`;
          return respond(200, { accessToken: token, user: { userId: '33333333-3333-3333-3333-333333333333', emailOrUserName: 'bryce@acme.com', name: 'Bryce Deneen', preferredLanguage: 'en', preferredTheme: 'light', isAccountActive: true, mustChangePassword: false } });
        }
        if (path === '/auth/useraccess') return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
        if (path === '/organizations') return respond(200, [{ organizationId: orgId, name: 'Acme Corp', slug: 'acme' }]);
        if (path === `/organizations/${orgId}`) return respond(200, { organizationId: orgId, name: 'Acme Corp', slug: 'acme' });
        if (path === '/connectors' && method === 'GET') return respond(200, catalog);
        if (path === '/connectors/generic_http/credential-schema' && method === 'GET') {
          return respond(200, {
            vendor: 'generic_http',
            testable: false,
            fields: [
              { key: 'apiKey', displayName: 'API key', type: 'password', required: true },
            ],
          });
        }
        if (path === `/organizations/${orgId}/connectors/usage` && method === 'GET') return respond(200, []);
        if (path === `/organizations/${orgId}/connectors` && method === 'GET') return respond(200, instances);
        if (path === `/organizations/${orgId}/connectors` && method === 'POST') {
          if (parsedBody) posts.push(parsedBody);
          const created = {
            ...instances[0]!,
            connectorInstanceId: 'inst-new-1',
            name: String(parsedBody?.name ?? 'New HTTP'),
          };
          instances.push(created);
          return respond(201, created);
        }
        if (path.includes('/dependents')) return respond(200, []);
        if (path === `/organizations/${orgId}/connectors/inst-in-use-1` && method === 'DELETE') {
          return respond(409, {
            code: 'CONNECTOR_INSTANCE_IN_USE',
            flows: [{ flowId: 'flow-orders-1', flowName: 'Order Sync', vertexNames: ['Fetch Orders'] }],
          });
        }
        if (path.includes('/flows')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/consent/pending')) return respond(200, []);
        if (path.includes('/notifications/unread-count')) return respond(200, { count: 0 });
        if (path.includes('/notifications')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/dashboard/kpis')) {
          const zero = { current: 0, previous: 0, deltaPct: 0, deltaDirection: 'FLAT' };
          return respond(200, { activeConnectors: zero, eventsPerMin: zero, errorRatePct: zero, avgLatencyMs: zero, slaCompliancePct: zero });
        }
        if (path.includes('/dashboard/')) return respond(200, []);
        if (path.includes('/diagnoses')) return respond(200, []);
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
    { orgId: ORG_ID },
  );

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('bryce@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });

  await page.evaluate((orgId) => {
    window.history.pushState({}, '', `/organizations/${orgId}/settings/connectors`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, ORG_ID);
  await expect(page.getByRole('button', { name: /Add connection|Add connector/i })).toBeVisible({ timeout: 10_000 });

  // Create a new HTTP connection and assert the POST payload and masked table row.
  await page.getByRole('button', { name: /Add connection|Add connector/i }).click();
  const pickerDialog = page.getByRole('dialog');
  await expect(pickerDialog).toBeVisible();
  await pickerDialog.getByRole('button', { name: /^HTTP$/i }).click();
  await pickerDialog.getByRole('button', { name: /^Next$/i }).click();

  await expect(pickerDialog.getByLabel(/API key/i)).toBeVisible();
  await pickerDialog.getByLabel(/^Name/i).fill('Billing API');
  const apiKeyInput = pickerDialog.getByLabel(/API key/i);
  await apiKeyInput.fill('tok_live_never_echo');
  await expect(apiKeyInput).toHaveValue('tok_live_never_echo');
  await expect(pickerDialog.getByRole('button', { name: /^Save$/i })).toBeEnabled({ timeout: 5_000 });
  await pickerDialog.getByRole('button', { name: /^Save$/i }).click();
  await expect(pickerDialog).toBeHidden();

  await expect(page.locator('tbody tr').filter({ hasText: 'Billing API' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('tok_live_never_echo');
  const connPosts = await page.evaluate(
    () => (window as unknown as { __connPosts?: Array<Record<string, unknown>> }).__connPosts ?? [],
  );
  expect(connPosts[0]).toMatchObject({
    connectorId: 'conn-http',
    name: 'Billing API',
    credsJson: { apiKey: 'tok_live_never_echo' },
  });

  // Attempt to delete an in-use connection returning 409 CONNECTOR_INSTANCE_IN_USE.
  await page.getByRole('button', { name: /Delete Prod HTTP/i }).click();
  const deleteDialog = page.getByRole('dialog');
  await expect(deleteDialog).toBeVisible();
  await deleteDialog.getByRole('button', { name: /^Delete$/i }).click();

  await expect(deleteDialog).toBeVisible();
  await expect(deleteDialog).toContainText('Order Sync');
  await expect(deleteDialog).toContainText('Fetch Orders');
  await expect(deleteDialog).not.toContainText(/disable it/i);
});
