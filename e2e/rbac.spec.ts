import { test, expect, type Page } from '@playwright/test';

const ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-rbac-1';
const RUN_ID = 'run-rbac-queued-1';

async function loginTo(page: Page, emailOrUserName: string, targetPath: string) {
  await page.goto(targetPath);
  await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
  await page.getByLabel(/email or username/i).fill(emailOrUserName);
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
}

async function pushRoute(page: Page, path: string) {
  await page.evaluate((target) => {
    window.history.pushState({}, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

async function installRoleMock(page: Page, email: string, name: string, perms: string[]) {
  await page.addInitScript(
    ({ orgId, flowId, runId, userEmail, userName, permissions }) => {
      const ver = {
        flowVersionId: 'ver-1',
        flowId,
        versionNumber: 1,
        data: {
          nodes: [
            {
              id: 't1',
              type: 'component',
              position: { x: 140, y: 180 },
              data: { componentId: 'generic.manual_trigger', componentVersion: 1 },
            },
          ],
          edges: [],
          viewport: { x: 0, y: 0, zoom: 1 },
        },
        createdAt: '2026-06-01T10:00:00.000Z',
        createdByUserId: '33333333-3333-3333-3333-333333333333',
      };
      const flow = {
        flowId,
        organizationId: orgId,
        name: 'RBAC Check Flow',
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
      const activeRun = {
        flowRunId: runId,
        flowId,
        flowVersionId: 'ver-1',
        organizationId: orgId,
        status: 'QUEUED',
        triggeredBy: 'MANUAL_UI',
        startedAt: '2026-06-01T10:00:00.000Z',
        finishedAt: null,
        flowName: 'RBAC Check Flow',
        rerunOptions: { rerunnable: false, fromStart: false, fromVertex: false },
      };

      const b64u = (v: unknown) =>
        btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const now = Math.floor(Date.now() / 1000);
      const token = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({
        sub: '33333333-3333-3333-3333-333333333333',
        username: userEmail,
        iat: now,
        exp: now + 900,
        tokenVersion: 0,
        userPermissions: [{ organizationId: orgId, permissions }],
      })}.${b64u('mock-sig')}`;
      const userObj = {
        userId: '33333333-3333-3333-3333-333333333333',
        emailOrUserName: userEmail,
        name: userName,
        preferredLanguage: 'en',
        preferredTheme: 'light',
        isAccountActive: true,
        mustChangePassword: false,
      };

      const origOpen = XMLHttpRequest.prototype.open;
      const origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...rest: unknown[]) {
        (this as unknown as Record<string, string>)['__m'] = String(method).toUpperCase();
        (this as unknown as Record<string, string>)['__u'] = String(url);
        return (origOpen as unknown as (...args: unknown[]) => void).apply(this, [method, url, ...rest]);
      };
      XMLHttpRequest.prototype.send = function (
        body?: Document | XMLHttpRequestBodyInit | null,
        ...rest: unknown[]
      ) {
        const rawUrl = (this as unknown as Record<string, string>)['__u'] ?? '';
        const method = (this as unknown as Record<string, string>)['__m'] ?? 'GET';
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
          return respond(200, { accessToken: token, user: userObj });
        }
        if (path === '/auth/useraccess') {
          return respond(200, { userPermissions: [{ organizationId: orgId, permissions }] });
        }
        if (path === '/organizations') return respond(200, [{ organizationId: orgId, name: 'Acme Corp', slug: 'acme' }]);
        if (path === `/organizations/${orgId}`) return respond(200, { organizationId: orgId, name: 'Acme Corp', slug: 'acme' });
        if (path === `/organizations/${orgId}/flows`) return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}`) return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) return respond(200, { items: [ver], hasMore: false });
        if (path === `/organizations/${orgId}/flows/${flowId}/versions/ver-1`) return respond(200, ver);
        if (path === `/organizations/${orgId}/runs` && method === 'GET') return respond(200, [activeRun]);
        if (path === `/organizations/${orgId}/runs/${runId}`) return respond(200, activeRun);
        if (path === `/organizations/${orgId}/runs/${runId}/vertex-results`) return respond(200, []);
        if (path === `/organizations/${orgId}/runs/${runId}/chain`) return respond(200, []);
        if (path === `/organizations/${orgId}/runs/${runId}/artifacts`) return respond(200, []);
        if (path === `/organizations/${orgId}/runs/${runId}/diagnoses`) return respond(200, []);
        if (path === `/organizations/${orgId}/secret-refs`) return respond(200, []);
        if (path === `/organizations/${orgId}/connectors/usage`) return respond(200, []);
        if (path === `/organizations/${orgId}/connectors`) return respond(200, []);
        if (path === '/connectors') return respond(200, []);
        if (path.includes('/components') && !path.includes('component-drift')) return respond(200, []);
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
        if (path.includes('/diagnoses')) return respond(200, []);
        if (path.includes('/flow-drift-summary')) return respond(200, { items: [] });
        return respond(501, { message: `Unmocked: ${method} ${path}` });
      };

      const origFetch = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (rawUrl.includes('/notifications/stream')) {
          return new Response(
            new ReadableStream({
              start(c) {
                init?.signal?.addEventListener('abort', () => {
                  try { c.close(); } catch { /* closed */ }
                }, { once: true });
              },
            }),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          );
        }
        return origFetch(input, init);
      };
    },
    { orgId: ORG_ID, flowId: FLOW_ID, runId: RUN_ID, userEmail: email, userName: name, permissions: perms },
  );
}

test.describe('RBAC — unauthenticated access guard (mocked)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  const PROTECTED_ROUTES = ['/flows', '/home', '/logs', '/secrets', '/admin/users'];

  for (const route of PROTECTED_ROUTES) {
    test(`${route} redirects an unauthenticated user to /login`, async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
    });
  }
});

test.describe('RBAC — authenticated authorization gates (mocked)', () => {
  test('a PLATFORM_ADMIN can open /admin/users', async ({ page }) => {
    await loginTo(page, 'platform@redbrick.com', '/admin/users');
    await expect(page).toHaveURL(/\/admin\/users/, { timeout: 10_000 });
    await expect(page.getByRole('heading', { name: /^Users$/i })).toBeVisible({ timeout: 10_000 });
  });

  test('a non-platform-admin org OWNER is denied /admin/users', async ({ page }) => {
    await loginTo(page, 'bryce@acme.com', '/admin/users');
    await expect(page).toHaveURL(/\/admin\/users/);
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('heading', { name: /^Users$/i })).not.toBeVisible();
  });

  test('an org member with FLOW_EDIT sees the "New flow" action', async ({ page }) => {
    await loginTo(page, 'bryce@acme.com', '/flows');
    await expect(page).toHaveURL(/\/flows$/, { timeout: 10_000 });
    await expect(page.getByRole('main').getByRole('button', { name: /new flow/i })).toBeVisible({ timeout: 10_000 });
  });

  test('an org member without FLOW_EDIT (OPERATOR) does not see the "New flow" action', async ({ page }) => {
    await loginTo(page, 'diana@acme.com', '/flows');
    await expect(page.getByRole('heading', { name: /^Flows$/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('main').getByRole('button', { name: /new flow/i })).not.toBeVisible();
  });
});

test.describe('RBAC — org-role UI visibility and route gates (mocked)', () => {
  test('VIEWER cannot create flows, cancel/stop runs, or access secrets, connectors, or admin', async ({ page }) => {
    await installRoleMock(page, 'viewer@acme.com', 'Viewer User', ['ORGANIZATION_READ', 'FLOW_READ']);

    await page.goto('/flows');
    await expect(page.getByRole('heading', { name: /^Flows$/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('main').getByRole('button', { name: /new flow/i })).toHaveCount(0);

    await pushRoute(page, '/logs');
    await expect(page.getByText('Queued').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('table').getByRole('button', { name: /cancel/i })).toHaveCount(0);

    await pushRoute(page, `/organizations/${ORG_ID}/runs/${RUN_ID}/inspect`);
    await expect(page.getByRole('main').locator('header').getByText('Queued', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('inspect-stop-button')).toHaveCount(0);

    await pushRoute(page, '/secrets');
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, `/organizations/${ORG_ID}/settings/connectors`);
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, '/admin/users');
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });
  });

  test('OPERATOR sees Cancel on /logs and Stop on run inspect, but cannot edit flows or manage secrets', async ({ page }) => {
    await installRoleMock(page, 'operator@acme.com', 'Operator User', [
      'ORGANIZATION_READ',
      'FLOW_READ',
      'FLOW_EXECUTE',
    ]);

    await page.goto('/flows');
    await expect(page.getByRole('heading', { name: /^Flows$/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('main').getByRole('button', { name: /new flow/i })).toHaveCount(0);

    await pushRoute(page, '/logs');
    await expect(page.getByText('Queued').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('table').getByRole('button', { name: /cancel/i }).first()).toBeVisible();

    await pushRoute(page, `/organizations/${ORG_ID}/runs/${RUN_ID}/inspect`);
    await expect(page.getByTestId('inspect-stop-button')).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, '/secrets');
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, `/organizations/${ORG_ID}/settings/connectors`);
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, '/admin/users');
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });
  });

  test('MEMBER can create flows, cannot cancel/stop runs, and cannot access secrets or admin', async ({ page }) => {
    await installRoleMock(page, 'member@acme.com', 'Member User', [
      'ORGANIZATION_READ',
      'FLOW_READ',
      'FLOW_EDIT',
    ]);

    await page.goto('/flows');
    await expect(page.getByRole('main').getByRole('button', { name: /new flow/i })).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, '/logs');
    await expect(page.getByText('Queued').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('table').getByRole('button', { name: /cancel/i })).toHaveCount(0);

    await pushRoute(page, `/organizations/${ORG_ID}/runs/${RUN_ID}/inspect`);
    await expect(page.getByRole('main').locator('header').getByText('Queued', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('inspect-stop-button')).toHaveCount(0);

    await pushRoute(page, '/secrets');
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, '/admin/users');
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });
  });

  test('ADMIN manages flows, runs, secrets, and connectors, but is denied /admin/users', async ({ page }) => {
    await installRoleMock(page, 'admin@acme.com', 'Admin User', [
      'ORGANIZATION_READ',
      'ORGANIZATION_UPDATE',
      'FLOW_READ',
      'FLOW_EDIT',
      'FLOW_EXECUTE',
      'SECRET_MANAGE',
      'CONNECTOR_MANAGE',
      'MEMBERSHIP_MANAGE',
    ]);

    await page.goto('/flows');
    await expect(page.getByRole('main').getByRole('button', { name: /new flow/i })).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, '/logs');
    await expect(page.locator('table').getByRole('button', { name: /cancel/i }).first()).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, `/organizations/${ORG_ID}/runs/${RUN_ID}/inspect`);
    await expect(page.getByTestId('inspect-stop-button')).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, '/secrets');
    await expect(page.getByRole('heading', { name: /^Secrets$/i })).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, `/organizations/${ORG_ID}/settings/connectors`);
    await expect(page.getByRole('heading', { name: /^Connectors$/i })).toBeVisible({ timeout: 10_000 });

    await pushRoute(page, '/admin/users');
    await expect(page.getByRole('heading', { name: /not authorized/i })).toBeVisible({ timeout: 10_000 });
  });
});
