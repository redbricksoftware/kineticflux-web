import { test, expect, type Locator } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-toolbar-layout';

async function expectToolbarNoOverlapOrOverflow(pill: Locator, requireSingleRow: boolean) {
  // Let ResizeObserver update container-tier toolbar layout after panel open/close.
  await pill.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  const report = await pill.evaluate((el) => {
    const overlay = el.closest('[data-testid="canvas-toolbar-overlay"]');
    const canvas = overlay?.parentElement;
    const canvasRect = canvas?.getBoundingClientRect();
    const pillRect = el.getBoundingClientRect();

    // Direct toolbar items: buttons and status chips (skipping nested buttons inside chips and hidden elements).
    const items = Array.from(el.children).filter((child) => {
      if (child.getAttribute('data-testid') === 'pill-divider') return false;
      if (child.getAttribute('aria-hidden') === 'true') return false;
      const r = child.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });

    const rects = items.map((child) => {
      const r = child.getBoundingClientRect();
      return {
        label:
          child.getAttribute('data-testid') ??
          child.getAttribute('aria-label') ??
          child.textContent?.trim().slice(0, 24) ??
          child.tagName,
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
      };
    });

    const overlaps: Array<{ a: string; b: string }> = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const b = rects[j]!;
        const xOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const yOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (xOverlap > 1 && yOverlap > 1) {
          overlaps.push({ a: a.label, b: b.label });
        }
      }
    }

    const outOfBounds = canvasRect
      ? rects.filter(
          (r) => r.left < canvasRect.left - 1 || r.right > canvasRect.right + 1,
        )
      : [];

    return {
      pillHeight: pillRect.height,
      pillLeft: pillRect.left,
      pillRight: pillRect.right,
      canvasLeft: canvasRect?.left ?? 0,
      canvasRight: canvasRect?.right ?? 0,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overlaps,
      outOfBounds,
    };
  });

  expect(report.overlaps, 'Toolbar controls must not overlap').toEqual([]);
  expect(report.outOfBounds, 'Toolbar controls must stay inside the canvas').toEqual([]);
  expect(report.pillLeft).toBeGreaterThanOrEqual(report.canvasLeft - 1);
  expect(report.pillRight).toBeLessThanOrEqual(report.canvasRight + 1);
  expect(report.scrollWidth).toBeLessThanOrEqual(report.clientWidth + 1);
  if (requireSingleRow) {
    expect(report.pillHeight).toBeLessThanOrEqual(52);
  }
}

test.describe('Editor toolbar adapts to canvas width without overlap or overflow', () => {
  for (const width of [1024, 1280, 1440, 1920]) {
    for (const lang of ['en', 'es', 'fr'] as const) {
      for (const panelOpen of [false, true]) {
        const stateLabel = panelOpen ? 'step panel open' : 'step list open, step panel closed';
        test(`${width}px (${lang}, ${stateLabel})`, async ({ page }) => {
          await page.setViewportSize({ width, height: 800 });

          await page.addInitScript(
            ({ orgId, flowId, locale }) => {
              try {
                localStorage.setItem('i18nextLng', locale);
                localStorage.setItem('kf.lang', locale);
              } catch {
                // ignore storage errors
              }

              const flow = {
                flowId,
                organizationId: orgId,
                name: 'Toolbar Width Verification Flow',
                description: '',
                icon: 'Workflow',
                gradient: '0',
                isActive: true,
                basedOnTemplateId: null,
                publishedVersionId: 'ver-15',
                draftVersionId: 'ver-16',
                flowFailureContact: null,
                createdAt: '2026-06-01T00:00:00.000Z',
                updatedAt: '2026-06-01T00:00:00.000Z',
                proServiceQuoteActive: false,
                isEphemeralTestRun: false,
                draftVersion: {
                  flowVersionId: 'ver-16',
                  flowId,
                  versionNumber: 16,
                  data: {
                    nodes: [
                      {
                        id: 'n1',
                        type: 'component',
                        position: { x: 100, y: 120 },
                        data: { componentId: 'generic.manual_trigger', componentVersion: 1 },
                      },
                    ],
                    edges: [],
                    viewport: { x: 0, y: 0, zoom: 1 },
                  },
                  createdAt: '2026-06-01T00:00:00.000Z',
                },
                publishedVersion: {
                  flowVersionId: 'ver-15',
                  flowId,
                  versionNumber: 15,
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
                      preferredLanguage: locale,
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
                if (path === `/organizations/${orgId}/flows`) {
                  return respond(200, { items: [flow], nextCursor: null });
                }
                if (path === `/organizations/${orgId}/flows/${flowId}`) return respond(200, flow);
                if (path === `/organizations/${orgId}/runs/run-cancelled-1`) {
                  return respond(200, {
                    flowRunId: 'run-cancelled-1',
                    organizationId: orgId,
                    flowId,
                    status: 'CANCELLED',
                    enqueuedAt: '2026-06-01T00:00:00.000Z',
                    startedAt: '2026-06-01T00:00:01.000Z',
                    finishedAt: '2026-06-01T00:00:02.000Z',
                  });
                }
                if (path === `/organizations/${orgId}/runs/run-cancelled-1/vertex-results`) return respond(200, []);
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
                    items: [
                      {
                        flowVersionId: 'ver-16',
                        flowId,
                        versionNumber: 16,
                        createdAt: '2026-06-01T00:00:00.000Z',
                        createdByUserId: '33333333-3333-3333-3333-333333333333',
                      },
                    ],
                    hasMore: false,
                  });
                }
                if (path === `/organizations/${orgId}/components` || path === '/admin/components') {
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
                if (path.includes('/component-drift')) {
                  return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
                }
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
                if (pathname.endsWith('/events') || pathname.endsWith('/notifications/stream')) {
                  const stream = new ReadableStream<Uint8Array>({
                    start(controller) {
                      init?.signal?.addEventListener('abort', () => {
                        try { controller.close(); } catch { /* closed */ }
                      }, { once: true });
                    },
                  });
                  return new Response(stream, {
                    status: 200,
                    headers: { 'Content-Type': 'text/event-stream' },
                  });
                }
                return origFetch(input, init);
              };
            },
            { orgId: ACME_ORG_ID, flowId: FLOW_ID, locale: lang },
          );

          await page.goto('/login');
          await page.getByLabel(/email|correo|courriel/i).fill('bryce@acme.com');
          await page.getByLabel(/password|contraseña|mot de passe/i).fill('password');
          await page.getByRole('button', { name: /sign in|iniciar sesión|se connecter/i }).click();
          await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
          await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });

          await page.evaluate(
            (targetUrl) => {
              window.history.pushState({}, '', targetUrl);
              window.dispatchEvent(new PopStateEvent('popstate'));
            },
            `/flows/${FLOW_ID}?run=run-cancelled-1`,
          );

          const pill = page.getByTestId('pill-container');
          await expect(pill).toBeVisible({ timeout: 15_000 });

          const node = page.locator('.react-flow__node').first();
          await expect(node).toBeVisible({ timeout: 10_000 });
          await node.click();
          await page.keyboard.press('ArrowRight');
          await expect(page.getByTestId('save-button')).toBeVisible({ timeout: 10_000 });
          await expect(page.getByTestId('test-run-button')).toBeVisible({ timeout: 10_000 });
          await expect(page.getByTestId('run-cancelled-pill')).toBeVisible({ timeout: 10_000 });

          if (!panelOpen) {
            const closeEditorBtn = page.getByRole('button', {
              name: /Close editor|Cerrar editor|Fermer l'éditeur/i,
            });
            await expect(closeEditorBtn).toBeVisible({ timeout: 5_000 });
            await closeEditorBtn.click();
            await page.getByRole('button', { name: /Triggers|Disparadores|Déclencheurs/i }).click();
            await expect(
              page.getByRole('button', { name: /Close palette|Cerrar paleta|Fermer la palette/i }),
            ).toBeVisible({ timeout: 5_000 });
          }

          await expectToolbarNoOverlapOrOverflow(pill, !panelOpen);
        });
      }
    }
  }

  for (const width of [1280, 1440]) {
    test(`${width}px (en, step panel open, no cancelled run chip) keeps Undo and status word visible`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });

      await page.addInitScript(
        ({ orgId, flowId }) => {
          try {
            localStorage.setItem('i18nextLng', 'en');
            localStorage.setItem('kf.lang', 'en');
          } catch {
            // ignore storage errors
          }

          const flow = {
            flowId,
            organizationId: orgId,
            name: 'Toolbar Width Verification Flow',
            description: '',
            icon: 'Workflow',
            gradient: '0',
            isActive: true,
            basedOnTemplateId: null,
            publishedVersionId: 'ver-15',
            draftVersionId: 'ver-16',
            flowFailureContact: null,
            createdAt: '2026-06-01T00:00:00.000Z',
            updatedAt: '2026-06-01T00:00:00.000Z',
            proServiceQuoteActive: false,
            isEphemeralTestRun: false,
            draftVersion: {
              flowVersionId: 'ver-16',
              flowId,
              versionNumber: 16,
              data: {
                nodes: [
                  {
                    id: 'n1',
                    type: 'component',
                    position: { x: 100, y: 120 },
                    data: { componentId: 'generic.manual_trigger', componentVersion: 1 },
                  },
                ],
                edges: [],
                viewport: { x: 0, y: 0, zoom: 1 },
              },
              createdAt: '2026-06-01T00:00:00.000Z',
            },
            publishedVersion: {
              flowVersionId: 'ver-15',
              flowId,
              versionNumber: 15,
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
            if (path === `/organizations/${orgId}/flows`) return respond(200, { items: [flow], nextCursor: null });
            if (path === `/organizations/${orgId}/flows/${flowId}`) return respond(200, flow);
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
                items: [
                  {
                    flowVersionId: 'ver-16',
                    flowId,
                    versionNumber: 16,
                    createdAt: '2026-06-01T00:00:00.000Z',
                    createdByUserId: '33333333-3333-3333-3333-333333333333',
                  },
                ],
                hasMore: false,
              });
            }
            if (path === `/organizations/${orgId}/components` || path === '/admin/components') {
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
            if (path.includes('/component-drift')) {
              return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
            }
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
            if (pathname.endsWith('/events') || pathname.endsWith('/notifications/stream')) {
              const stream = new ReadableStream<Uint8Array>({
                start(controller) {
                  init?.signal?.addEventListener('abort', () => {
                    try { controller.close(); } catch { /* closed */ }
                  }, { once: true });
                },
              });
              return new Response(stream, {
                status: 200,
                headers: { 'Content-Type': 'text/event-stream' },
              });
            }
            return origFetch(input, init);
          };
        },
        { orgId: ACME_ORG_ID, flowId: FLOW_ID },
      );

      await page.goto('/login');
      await page.getByLabel(/email|correo|courriel/i).fill('bryce@acme.com');
      await page.getByLabel(/password|contraseña|mot de passe/i).fill('password');
      await page.getByRole('button', { name: /sign in|iniciar sesión|se connecter/i }).click();
      await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
      await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });

      await page.evaluate(
        (targetUrl) => {
          window.history.pushState({}, '', targetUrl);
          window.dispatchEvent(new PopStateEvent('popstate'));
        },
        `/flows/${FLOW_ID}`,
      );

      const pill = page.getByTestId('pill-container');
      await expect(pill).toBeVisible({ timeout: 15_000 });

      const node = page.locator('.react-flow__node').first();
      await expect(node).toBeVisible({ timeout: 10_000 });
      await node.click();
      await page.keyboard.press('ArrowRight');
      await expect(page.getByTestId('save-button')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('canvas-undo-button')).toBeVisible();
      await expect(page.getByTestId('pill-status-chip')).toContainText('Unsaved changes');
      await expectToolbarNoOverlapOrOverflow(pill, true);
    });
  }
});
