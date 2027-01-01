import { test, expect, type Page } from '@playwright/test';

const ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-unsaved-1';

async function installFlowCanvasMock(page: Page) {
  await page.addInitScript(
    ({ orgId, flowId }) => {
      const savedPatches: Array<Record<string, unknown>> = [];
      (window as unknown as { __savedPatches?: typeof savedPatches }).__savedPatches = savedPatches;

      const ver = {
        flowVersionId: 'ver-1',
        flowId,
        versionNumber: 1,
        data: {
          nodes: [
            {
              id: 'http1',
              type: 'component',
              position: { x: 240, y: 180 },
              data: {
                componentId: 'kineticflux.http_request',
                componentVersion: 10,
                label: 'Fetch Orders',
                url: 'https://postman-echo.com/get',
              },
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
        name: 'Unsaved Guard Flow',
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
        draftVersion: ver,
        publishedVersion: null,
      };
      const manifests = [
        {
          componentId: 'kineticflux.http_request',
          vendor: 'generic_http',
          vendorDisplayName: 'HTTP',
          name: 'http_request',
          displayName: 'HTTP Request',
          icon: 'Globe',
          category: 'CONNECTOR',
          kind: 'ACTION',
          version: 10,
          changelog: [],
          inputs: [
            { name: 'url', displayName: 'URL', type: 'STRING', required: true },
          ],
          outputs: [
            { name: 'body', displayName: 'Body', type: 'HANDLE', handleType: 'json' },
          ],
        },
      ];
      const perms = [
        'ORGANIZATION_READ',
        'ORGANIZATION_UPDATE',
        'FLOW_READ',
        'FLOW_EDIT',
        'FLOW_EXECUTE',
        'FLOW_PUBLISH',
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
          const parsedBody = typeof body === 'string' ? JSON.parse(body) as Record<string, unknown> : {};
          savedPatches.push(parsedBody);
          const nextData = (parsedBody['data'] ?? ver.data) as typeof ver.data;
          ver.data = nextData;
          flow.draftVersion = { ...ver };
          return respond(200, flow);
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/draft` && method === 'PUT') {
          const parsedBody = typeof body === 'string' ? JSON.parse(body) as Record<string, unknown> : {};
          savedPatches.push(parsedBody);
          const nextData = (parsedBody['data'] ?? ver.data) as typeof ver.data;
          ver.data = nextData;
          flow.draftVersion = { ...ver };
          return respond(200, { flowVersionId: 'ver-1', versionNumber: 1, data: nextData });
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) return respond(200, { items: [ver], hasMore: false });
        if (path === `/organizations/${orgId}/flows/${flowId}/versions/ver-1`) return respond(200, ver);
        if (path === `/organizations/${orgId}/flows/${flowId}/runs`) return respond(200, []);
        if (path.includes('/components') && !path.includes('component-drift')) return respond(200, manifests);
        if (path.includes('/connectors')) return respond(200, []);
        if (path.includes('/secret-refs')) return respond(200, []);
        if (path.includes('/consent/pending')) return respond(200, []);
        if (path.includes('/notifications/unread-count')) return respond(200, { count: 0 });
        if (path.includes('/notifications')) return respond(200, { items: [], nextCursor: null });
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
    { orgId: ORG_ID, flowId: FLOW_ID },
  );
}

test.describe('Unsaved work guard on flow canvas (mocked)', () => {
  test('dismissing confirm stays with edits intact; after saving, leaving succeeds without prompting', async ({ page }) => {
    await installFlowCanvasMock(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const dialogs: string[] = [];
    page.on('dialog', async (dialog) => {
      dialogs.push(dialog.message());
      await dialog.dismiss();
    });

    await page.goto(`/flows/${FLOW_ID}`);
    const node = page.locator('.react-flow__node[data-id="http1"]');
    await expect(node).toBeVisible({ timeout: 15_000 });
    const urlInput = node.getByRole('textbox').first();
    await expect(urlInput).toBeVisible({ timeout: 10_000 });
    await urlInput.fill('https://postman-echo.com/post');
    await expect(page.getByText(/Unsaved changes/i)).toBeVisible();

    // Navigating away while dirty triggers window.confirm; dismissing keeps us and our edit.
    await page.getByRole('link', { name: /^Flows/i }).first().click();
    await expect.poll(() => dialogs.length).toBe(1);
    await expect(page).toHaveURL(new RegExp(`/flows/${FLOW_ID}$`));
    await expect(urlInput).toHaveValue('https://postman-echo.com/post');

    // Saving clears dirty state and persists the updated URL.
    await page.getByRole('button', { name: /^Save$/i }).click();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { __savedPatches?: Array<Record<string, unknown>> }).__savedPatches?.length ?? 0,
        ),
      )
      .toBe(1);

    const saved = await page.evaluate(
      () => (window as unknown as { __savedPatches?: Array<{ data?: { nodes?: Array<{ data?: { url?: string } }> } }> }).__savedPatches ?? [],
    );
    expect(saved[0]?.data?.nodes?.[0]?.data?.url).toBe('https://postman-echo.com/post');

    // Wait for dirty state to clear after Save resolves.
    await expect(page.getByText(/Unsaved changes/i)).toBeHidden();

    // Now navigating away succeeds without another prompt.
    await page.getByRole('link', { name: /^Flows/i }).first().click();
    await expect(page).toHaveURL(/\/flows$/, { timeout: 10_000 });
    expect(dialogs).toHaveLength(1);
  });

  test('accepting confirm discards unsaved edits and leaves the canvas', async ({ page }) => {
    await installFlowCanvasMock(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const dialogs: string[] = [];
    page.on('dialog', async (dialog) => {
      dialogs.push(dialog.message());
      await dialog.accept();
    });

    await page.goto(`/flows/${FLOW_ID}`);
    const node = page.locator('.react-flow__node[data-id="http1"]');
    await expect(node).toBeVisible({ timeout: 15_000 });
    const urlInput = node.getByRole('textbox').first();
    await expect(urlInput).toBeVisible({ timeout: 10_000 });
    await urlInput.fill('https://postman-echo.com/anything');
    await expect(page.getByText(/Unsaved changes/i)).toBeVisible();

    await page.getByRole('link', { name: /^Flows/i }).first().click();
    await expect.poll(() => dialogs.length).toBe(1);
    await expect(page).toHaveURL(/\/flows$/, { timeout: 10_000 });
  });
});
