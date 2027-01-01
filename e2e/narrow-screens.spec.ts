import { test, expect, type Page } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-narrow-1';

async function installMocks(page: Page) {
  await page.addInitScript(
    ({ orgId, flowId }) => {
      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Webhook Echo Review With A Very Long Flow Name For Narrow Screens',
        description: 'Checks narrow layouts',
        icon: 'Workflow',
        gradient: '0',
        isActive: true,
        basedOnTemplateId: null,
        publishedVersionId: 'ver-1',
        draftVersionId: 'ver-1',
        flowFailureContact: null,
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
        componentIds: ['generic.webhook_trigger', 'core.data-mapper', 'generic.http_request'],
        draftVersion: {
          flowVersionId: 'ver-1',
          flowId,
          versionNumber: 1,
          data: {
            nodes: [
              {
                id: 'n1',
                type: 'component',
                position: { x: 80, y: 120 },
                data: { componentId: 'generic.manual_trigger', componentVersion: 1 },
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

        const perms = [
          'ORGANIZATION_READ',
          'ORGANIZATION_UPDATE',
          'FLOW_READ',
          'FLOW_EDIT',
          'FLOW_EXECUTE',
          'FLOW_PUBLISH',
          'FLOW_DELETE',
          'SECRET_MANAGE',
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
              name: 'Bryce Deneen Long Name',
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
        if (path === `/organizations/${orgId}/flows/${flowId}`) return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) {
          return respond(200, { items: [{ flowVersionId: 'ver-1', flowId, versionNumber: 1, createdAt: '2026-06-01T00:00:00Z' }], hasMore: false });
        }
        if (path === `/organizations/${orgId}/runs`) {
          return respond(200, [
            {
              flowRunId: 'run-1',
              organizationId: orgId,
              flowId,
              status: 'SUCCEEDED',
              triggeredBy: 'MANUAL_UI',
              enqueuedAt: '2026-06-01T00:00:00.000Z',
              startedAt: '2026-06-01T00:00:01.000Z',
              finishedAt: '2026-06-01T00:00:02.000Z',
              totalCostMicros: '0',
            },
          ]);
        }
        if (path.includes('/runs/flow-filter-options')) {
          return respond(200, [{ flowId, name: flow.name, deletedAt: null }]);
        }
        if (path === `/organizations/${orgId}/secret-refs`) {
          return respond(200, [
            {
              secretRefId: 'sec-1',
              name: 'API_KEY_WITH_A_REALLY_LONG_NAME',
              kind: 'generic',
              createdAt: '2026-06-01T00:00:00.000Z',
              lastUsedAt: null,
              allowedOnAgents: false,
            },
          ]);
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
        if (path.includes('/components') && !path.includes('component-drift')) {
          return respond(200, [
            {
              componentId: 'generic.manual_trigger',
              vendor: 'generic',
              name: 'manual_trigger',
              displayName: 'Manual',
              description: 'Manual trigger',
              icon: 'play',
              category: 'TRIGGER',
              kind: 'TRIGGER',
              version: 1,
              changelog: [],
              inputs: [],
              outputs: [],
            },
          ]);
        }
        if (path.includes('/component-drift')) return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
        if (path.includes('/flow-drift-summary')) return respond(200, { items: [] });
        if (path.includes('/todos')) return respond(200, []);
        if (path.includes('/triggers')) return respond(200, []);
        if (path.includes('/diagnoses')) return respond(200, []);
        if (path.includes('/interface')) return respond(422, { message: 'Not callable' });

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
}

async function navigateClientSide(page: Page, targetPath: string) {
  await page.evaluate((path) => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, targetPath);
}

async function assertTopbarAndDocumentFit(page: Page) {
  const layout = await page.evaluate(() => {
    const header = document.querySelector('header');
    const headerRect = header?.getBoundingClientRect();
    return {
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      headerScrollWidth: header?.scrollWidth ?? 0,
      headerClientWidth: header?.clientWidth ?? 0,
      headerRightOverflow: headerRect
        ? Array.from(header?.querySelectorAll('a,button,select') ?? []).some(
            (el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > headerRect.right + 1,
          )
        : false,
    };
  });
  expect(layout.docScrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  expect(layout.headerScrollWidth).toBeLessThanOrEqual(layout.headerClientWidth + 1);
  expect(layout.headerRightOverflow).toBe(false);
}

test.describe('Narrow screens (390px and 768px)', () => {
  for (const viewport of [
    { width: 390, height: 844, isPhone: true },
    { width: 768, height: 900, isPhone: false },
  ]) {
    test(`${viewport.width}x${viewport.height}: topbar, drawer, tables, and flow viewer fit cleanly`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await installMocks(page);

      await page.goto('/login');
      await page.getByLabel(/email/i).fill('bryce@acme.com');
      await page.getByLabel(/password/i).fill('password');
      await page.getByRole('button', { name: /sign in/i }).click();
      await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });

      // Hamburger visible and opens/closes drawer cleanly
      const toggle = page.getByTestId('mobile-nav-toggle');
      await expect(toggle).toBeVisible();
      await toggle.click();
      await expect(page.getByTestId('mobile-nav-drawer')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('mobile-nav-drawer')).not.toBeVisible();

      for (const route of ['/home', '/flows', '/logs', '/secrets']) {
        await navigateClientSide(page, route);
        await expect(page.locator('#main-content')).toBeVisible();
        await assertTopbarAndDocumentFit(page);
      }

      // Logs and secrets tables live inside scrollable containers
      await navigateClientSide(page, '/logs');
      const logsScroller = await page.locator('table').first().evaluate((table) => {
        let el = table.parentElement;
        while (el) {
          const ov = getComputedStyle(el).overflowX;
          if (ov === 'auto' || ov === 'scroll') return true;
          el = el.parentElement;
        }
        return false;
      });
      expect(logsScroller).toBe(true);

      await navigateClientSide(page, '/secrets');
      await expect(page.getByText('API_KEY_WITH_A_REALLY_LONG_NAME')).toBeVisible({ timeout: 10_000 });
      const secretsScroller = await page.locator('table').first().evaluate((table) => {
        let el = table.parentElement;
        while (el) {
          const ov = getComputedStyle(el).overflowX;
          if (ov === 'auto' || ov === 'scroll') return true;
          el = el.parentElement;
        }
        return false;
      });
      expect(secretsScroller).toBe(true);

      // Flow editor on phone shows calm read-only notice instead of clipped editing chrome
      await navigateClientSide(page, `/flows/${FLOW_ID}`);
      await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 10_000 });
      await assertTopbarAndDocumentFit(page);
      if (viewport.isPhone) {
        await expect(page.getByTestId('phone-readonly-notice')).toBeVisible();
        await expect(page.getByTestId('pill-container')).toHaveCount(0);
      } else {
        await expect(page.getByTestId('phone-readonly-notice')).toHaveCount(0);
      }
    });
  }
});
