import { test, expect, type Page } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-narrow-1';

async function installMocks(page: Page) {
  await page.addInitScript(
    ({ orgId, flowId }) => {
      const flow = {
        flowId,
        organizationId: orgId,
        name: 'WebhookEchoReviewWithAnExtremelyLongUnbrokenFlowName012345678901234567890123456789',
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
              {
                id: 'n2',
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

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill('bryce@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });
}

test.describe('Narrow screens (390px and 768px)', () => {
  test('390x844: drawer focus trap, theme menu, clamped logs row, scrollable tables, and phone read-only flow viewer', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installMocks(page);
    await signIn(page);

    // Drawer opens as modal dialog, traps focus inside, and returns focus on Escape
    const toggle = page.getByTestId('mobile-nav-toggle');
    await expect(toggle).toBeVisible();
    await toggle.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    const focusInsideDrawer = await page.getByTestId('mobile-nav-drawer').evaluate(
      (el) => el.contains(document.activeElement),
    );
    expect(focusInsideDrawer).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('mobile-nav-drawer')).not.toBeVisible();
    await expect(toggle).toBeFocused();

    // Theme choice is available in UserMenu on phones
    await page.getByRole('button', { name: /user menu/i }).click();
    await page.getByRole('menuitem', { name: /^dark$/i }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);

    for (const route of ['/home', '/flows', '/logs', '/secrets']) {
      await navigateClientSide(page, route);
      await expect(page.locator('#main-content')).toBeVisible();
      await assertTopbarAndDocumentFit(page);
    }

    // Logs table scrolls and keeps long flow names to at most 2 lines with a min-width
    await navigateClientSide(page, '/logs');
    const logsRow = page.getByTestId('run-row-run-1');
    await expect(logsRow).toBeVisible({ timeout: 10_000 });
    const logsMetrics = await logsRow.evaluate((row) => {
      const table = row.closest('table');
      let scroller = false;
      let el = table?.parentElement ?? null;
      while (el) {
        const ov = getComputedStyle(el).overflowX;
        if (ov === 'auto' || ov === 'scroll') {
          scroller = true;
          break;
        }
        el = el.parentElement;
      }
      const firstCell = row.querySelector('td');
      const link = firstCell?.querySelector('a');
      return {
        scroller,
        cellWidth: firstCell?.getBoundingClientRect().width ?? 0,
        linkHeight: link?.getBoundingClientRect().height ?? 0,
        rowHeight: row.getBoundingClientRect().height,
      };
    });
    expect(logsMetrics.scroller).toBe(true);
    expect(logsMetrics.cellWidth).toBeGreaterThanOrEqual(180);
    expect(logsMetrics.linkHeight).toBeLessThanOrEqual(44);
    expect(logsMetrics.rowHeight).toBeLessThanOrEqual(90);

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

    // Clean flow editor on phone shows calm read-only notice instead of clipped editing chrome
    await navigateClientSide(page, `/flows/${FLOW_ID}`);
    await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 10_000 });
    await assertTopbarAndDocumentFit(page);
    await expect(page.getByTestId('phone-readonly-notice')).toBeVisible();
    await expect(page.getByTestId('pill-container')).toHaveCount(0);
  });

  test('768x900: layout fits and resizing to 390px with unsaved changes keeps edit mode active', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    await installMocks(page);
    await signIn(page);

    for (const route of ['/home', '/flows', '/logs', '/secrets']) {
      await navigateClientSide(page, route);
      await expect(page.locator('#main-content')).toBeVisible();
      await assertTopbarAndDocumentFit(page);
    }

    await navigateClientSide(page, `/flows/${FLOW_ID}`);
    await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 10_000 });
    await assertTopbarAndDocumentFit(page);
    await expect(page.getByTestId('phone-readonly-notice')).toHaveCount(0);

    // Mark canvas dirty via Tidy up (visible directly on the measured toolbar at 768px)
    await page.getByTestId('canvas-tidy-up-button').click();
    await expect(page.getByTestId('save-button')).toBeVisible();

    // Resizing below 768px with unsaved edits must keep edit mode active so work can be saved
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('phone-readonly-notice')).toHaveCount(0);
    await expect(page.getByTestId('pill-container')).toBeVisible();
    await expect(page.getByTestId('save-button')).toBeVisible();

    // Open a step drawer at 390px and verify it never overflows the screen
    await page.locator('.react-flow__node').first().click({ position: { x: 40, y: 18 } });
    const panel = page.getByTestId('node-editor-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.width).toBeLessThanOrEqual(390);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(390);
    await expect(panel.getByRole('button', { name: /close/i })).toBeVisible();
    const closeBox = await panel.getByRole('button', { name: /close/i }).boundingBox();
    expect(closeBox).not.toBeNull();
    expect(closeBox!.x + closeBox!.width).toBeLessThanOrEqual(390);
  });
});
