import { test, expect } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

test('organization settings tabs wrap cleanly without horizontal clipping at 1280px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.addInitScript(
    ({ orgId }) => {
      const perms = [
        'ORGANIZATION_READ',
        'ORGANIZATION_UPDATE',
        'FLOW_READ',
        'FLOW_EDIT',
        'SECRET_MANAGE',
        'ASSIST_ORG_CONFIGURE',
        'CONNECTOR_MANAGE',
        'AGENT_READ',
        'MCP_SERVER_READ',
        'MEMBERSHIP_MANAGE',
        'MANAGE_ORG_VAULT',
        'PROVIDER_ALLOWLIST_MANAGE',
        'BILLING_MANAGE',
      ];
      const b64u = (v: unknown) =>
        btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const now = Math.floor(Date.now() / 1000);
      const token = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({
        sub: '33333333-3333-3333-3333-333333333333',
        username: 'alex@acme.com',
        iat: now,
        exp: now + 900,
        tokenVersion: 0,
        userPermissions: [{ organizationId: orgId, permissions: perms }],
      })}.${b64u('mock-sig')}`;
      const user = {
        userId: '33333333-3333-3333-3333-333333333333',
        emailOrUserName: 'alex@acme.com',
        name: 'Alex Morgan',
        preferredLanguage: 'en',
        preferredTheme: 'light',
        isAccountActive: true,
        mustChangePassword: false,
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

        if ((path === '/auth/login' || path === '/auth/refresh_token') && method === 'POST') {
          return respond(200, { accessToken: token, user });
        }
        if (path === '/auth/useraccess') {
          return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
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
        if (path.includes('/credits')) {
          return respond(200, {
            configured: false,
            balanceCredits: 0,
            spentCredits: 0,
            remainingCredits: 0,
            monthlyAllowanceCredits: 0,
          });
        }
        if (path.includes('/usage')) return respond(200, { items: [], total: 0 });
        if (path.includes('/top-flows')) return respond(404, { code: 'BILLING_NOT_CONFIGURED' });
        if (path.includes('/flows')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/runs')) return respond(200, []);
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
              init?.signal?.addEventListener(
                'abort',
                () => {
                  try {
                    controller.close();
                  } catch {
                    // closed
                  }
                },
                { once: true },
              );
            },
          });
          return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        return origFetch(input, init);
      };
    },
    { orgId: ACME_ORG_ID },
  );

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('alex@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });

  await page.evaluate(
    (targetUrl) => {
      window.history.pushState({}, '', targetUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
    `/organizations/${ACME_ORG_ID}/settings/usage`,
  );

  const nav = page.locator('#main-content nav').first();
  await expect(nav.getByRole('link', { name: 'Billing' })).toBeVisible({ timeout: 10_000 });

  const metrics = await nav.evaluate((el) => {
    const navRect = el.getBoundingClientRect();
    const links = Array.from(el.querySelectorAll('a')).map((a) => {
      const r = a.getBoundingClientRect();
      return {
        text: a.textContent?.trim() ?? '',
        left: r.left,
        right: r.right,
      };
    });
    return {
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      navRight: navRect.right,
      viewportWidth: window.innerWidth,
      links,
    };
  });

  expect(metrics.links.length).toBeGreaterThanOrEqual(10);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
  for (const link of metrics.links) {
    expect(link.left).toBeGreaterThanOrEqual(0);
    expect(link.right).toBeLessThanOrEqual(metrics.navRight + 1);
    expect(link.right).toBeLessThanOrEqual(metrics.viewportWidth);
  }
});
