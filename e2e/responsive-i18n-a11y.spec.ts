import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-sweep-1';

const RAW_KEY_PATTERN = /\b(?:common|settings|canvas|errors|admin|auth|runs|nav):[a-z]/;

const MAIN_PAGES = [
  { name: 'home', path: '/home' },
  { name: 'flows', path: '/flows' },
  { name: 'canvas', path: `/flows/${FLOW_ID}` },
  { name: 'logs', path: '/logs' },
  { name: 'secrets', path: '/secrets' },
  { name: 'connectors', path: `/organizations/${ORG_ID}/settings/connectors` },
  { name: 'members', path: `/organizations/${ORG_ID}/settings/members` },
  { name: 'profile', path: '/settings/profile' },
  { name: 'assist', path: '/assist' },
] as const;

async function installSweepMock(page: Page, locale: 'es' | 'fr') {
  await page.addInitScript(
    ({ orgId, flowId, lang }) => {
      try {
        localStorage.setItem('i18nextLng', lang);
        localStorage.setItem('kf.lang', lang);
        localStorage.setItem(
          'kf-theme',
          JSON.stringify({ state: { pref: 'dark' }, version: 0 }),
        );
      } catch {
        // ignore storage errors
      }

      const unmocked: string[] = [];
      (window as unknown as Record<string, unknown>)['__unmocked'] = unmocked;

      const ver = {
        flowVersionId: 'ver-1',
        flowId,
        versionNumber: 1,
        data: {
          nodes: [
            {
              id: 't1',
              type: 'component',
              position: { x: 120, y: 120 },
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
        name: 'Sample Flow',
        description: '',
        icon: 'Workflow',
        gradient: '0',
        isActive: true,
        basedOnTemplateId: null,
        publishedVersionId: 'ver-1',
        draftVersionId: 'ver-1',
        flowFailureContact: null,
        componentIds: ['generic.manual_trigger'],
        createdAt: '2026-06-01T10:00:00.000Z',
        updatedAt: '2026-06-01T10:00:00.000Z',
        draftVersion: ver,
        publishedVersion: ver,
      };
      const manifests = [
        {
          componentId: 'generic.manual_trigger',
          vendor: 'generic',
          name: 'manual_trigger',
          displayName: 'Manual',
          icon: 'Play',
          category: 'TRIGGER',
          kind: 'TRIGGER',
          version: 1,
          changelog: [],
          inputs: [],
          outputs: [{ name: 'out', displayName: 'Out', type: 'HANDLE', handleType: 'json' }],
        },
      ];
      const perms = [
        'ORGANIZATION_READ',
        'ORGANIZATION_UPDATE',
        'FLOW_READ',
        'FLOW_EDIT',
        'FLOW_EXECUTE',
        'FLOW_PUBLISH',
        'SECRET_READ',
        'SECRET_MANAGE',
        'CONNECTOR_MANAGE',
        'DASHBOARD_VIEW',
        'MEMBERSHIP_MANAGE',
      ];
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
        if (parsed.origin !== window.location.origin) {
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
          return respond(200, {
            accessToken: token,
            user: {
              userId: '33333333-3333-3333-3333-333333333333',
              emailOrUserName: 'bryce@acme.com',
              name: 'Bryce Deneen',
              preferredLanguage: lang,
              preferredTheme: 'dark',
              isAccountActive: true,
              mustChangePassword: false,
            },
          });
        }
        if (path === '/auth/useraccess') return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
        if (path === '/auth/profile') {
          return respond(200, {
            user: {
            userId: '33333333-3333-3333-3333-333333333333',
            emailOrUserName: 'bryce@acme.com',
            name: 'Bryce Deneen',
            preferredLanguage: lang,
            preferredTheme: 'dark',
            isAccountActive: true,
            mustChangePassword: false,
            },
            memberships: [],
          });
        }
        if (path === '/organizations') return respond(200, [{ organizationId: orgId, name: 'Acme Corp', slug: 'acme' }]);
        if (path === `/organizations/${orgId}`) return respond(200, { organizationId: orgId, name: 'Acme Corp', slug: 'acme' });
        if (path === `/organizations/${orgId}/flows` && method === 'GET') return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) return respond(200, { items: [ver], hasMore: false });
        if (path === `/organizations/${orgId}/flows/${flowId}/versions/ver-1`) return respond(200, ver);
        if (path === `/organizations/${orgId}/flows/${flowId}/runs`) return respond(200, []);
        if (path === `/organizations/${orgId}/flows/${flowId}/triggers`) return respond(200, []);
        if (path === `/organizations/${orgId}/flows/${flowId}/component-drift`) return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
        if (path === `/organizations/${orgId}/memberships`) {
          return respond(200, {
            items: [
              {
                roleMembershipId: 'mem-1',
                userId: '33333333-3333-3333-3333-333333333333',
                emailOrUserName: 'bryce@acme.com',
                name: 'Bryce Deneen',
                roleENUM: 'OWNER',
                isActive: true,
                createdAt: '2026-01-01T00:00:00.000Z',
              },
            ],
            total: 1,
            page: 1,
            pageSize: 50,
          });
        }
        if (path === `/organizations/${orgId}/invitations`) {
          return respond(200, {
            items: [
              {
                invitationId: 'inv-1',
                email: 'somebody.with.a.long.address@example.com',
                roleENUM: 'MEMBER',
                invitedByUserId: '33333333-3333-3333-3333-333333333333',
                invitedByName: 'Bryce Deneen',
                expiresAt: '2027-01-08T00:00:00.000Z',
                createdAt: '2027-01-01T00:00:00.000Z',
                status: 'pending',
              },
            ],
            mailSetUp: true,
            grantableRoles: ['MEMBER', 'VIEWER'],
          });
        }
        if (path === `/organizations/${orgId}/runs/flow-filter-options`) return respond(200, []);
        if (path === `/organizations/${orgId}/runs`) return respond(200, []);
        if (path === `/organizations/${orgId}/secret-refs`) return respond(200, []);
        if (path === `/organizations/${orgId}/connectors/instances/usage`) return respond(200, []);
        if (path === `/organizations/${orgId}/connectors/usage`) return respond(200, []);
        if (path === `/organizations/${orgId}/connectors`) return respond(200, []);
        if (path === '/connectors') return respond(200, []);
        if (path.includes('/assist/conversations')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/assist/status') || path.includes('/assist/config') || path.includes('/assist/settings')) {
          return respond(200, { enabled: false, configured: false, providers: [] });
        }
        if (path.includes('/components') && !path.includes('component-drift')) return respond(200, manifests);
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
        if (path.includes('/dashboard/throughput')) return respond(200, { buckets: [] });
        if (path.includes('/dashboard/heatmap')) return respond(200, { cells: [], flowIds: [] });
        if (path.includes('/dashboard/')) return respond(200, []);
        if (path.includes('/token-svc/usage/top-flows')) return respond(200, []);
        if (path.includes('/credits')) {
          return respond(200, { configured: false, balanceMicrocredits: 0, monthlyQuotaMicrocredits: 0 });
        }
        if (path.includes('/diagnoses')) return respond(200, []);
        if (path.includes('/flow-drift-summary')) return respond(200, { items: [] });
        unmocked.push(`${method} ${path}`);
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
    { orgId: ORG_ID, flowId: FLOW_ID, lang: locale },
  );
}

/** The checks are about the page with its data, not about its loading state. */
async function pageHasSettled(page: Page) {
  let before = '';
  await expect
    .poll(
      async () => {
        const now = await page.locator('body').innerHTML();
        const same = now === before;
        before = now;
        return same;
      },
      { intervals: [250], timeout: 10_000 },
    )
    .toBe(true);
}

test.describe('Responsive (390px), dark mode, i18n, and accessibility sweep', () => {
  for (const locale of ['es', 'fr'] as const) {
    test(`main pages have no overflow, raw keys, console errors, or critical/serious a11y issues (${locale}, dark, 390px)`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          const text = msg.text();
          const url = msg.location().url;
          if (
            url.startsWith('https://fonts.gstatic.com/') ||
            url.startsWith('https://fonts.googleapis.com/') ||
            text.includes('fonts.googleapis.com') ||
            text.includes('fonts.gstatic.com')
          ) {
            return;
          }
          consoleErrors.push(url ? `${text} (${url})` : text);
        }
      });

      await installSweepMock(page, locale);
      await page.goto('/home');
      await expect(page.locator('html')).toHaveClass(/\bdark\b/, { timeout: 10_000 });
      await expect(page.getByRole('main')).toBeVisible({ timeout: 10_000 });

      for (const entry of MAIN_PAGES) {
        await page.evaluate((target) => {
          window.history.pushState({}, '', target);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }, entry.path);
        await expect(page.getByRole('main')).toBeVisible({ timeout: 10_000 });
        await expect(page.locator('main')).not.toHaveText(/^\s*$/);
        await pageHasSettled(page);

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `Horizontal overflow on ${entry.name} (${locale})`).toBeLessThanOrEqual(2);

        const bodyText = await page.locator('body').innerText();
        expect(
          RAW_KEY_PATTERN.test(bodyText),
          `Raw translation key visible on ${entry.name} (${locale})`,
        ).toBe(false);

        const results = await new AxeBuilder({ page }).analyze();
        const serious = results.violations
          .filter((v) => v.impact === 'critical' || v.impact === 'serious')
          .map((v) => `${v.impact}: ${v.id} (${v.help}) [${v.nodes.length} node(s)]`);
        expect(serious, `Axe violations on ${entry.name} (${locale})`).toEqual([]);
      }

      const unmocked = await page.evaluate(
        () => (window as unknown as Record<string, string[]>)['__unmocked'] ?? [],
      );
      expect(unmocked, `Unexpected 501 requests (${locale})`).toEqual([]);
      expect(pageErrors, `Page errors (${locale})`).toEqual([]);
      expect(consoleErrors, `Console errors (${locale})`).toEqual([]);
    });
  }
});
