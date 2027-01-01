import { test, expect } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-toolbar-layout';

test.describe('Editor toolbar stays single-row from 1024px', () => {
  for (const width of [1024, 1440]) {
    for (const lang of ['en', 'es', 'fr'] as const) {
      test(`${width}px (${lang}): single row with step list open and longest dirty/cancelled state`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });

        await page.addInitScript(
          ({ orgId, flowId, locale }) => {
            try {
              localStorage.setItem('i18nextLng', locale);
              localStorage.setItem('kf.lang', locale);
            } catch {
              // ignore storage errors
            }

            const origFetch = window.fetch.bind(window);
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

            const jsonResp = (body: unknown, status = 200) =>
              new Response(JSON.stringify(body), {
                status,
                headers: { 'Content-Type': 'application/json' },
              });

            window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
              const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
              let path = urlStr;
              try {
                path = new URL(urlStr, window.location.origin).pathname;
              } catch {
                // keep raw
              }
              if (path === `/organizations/${orgId}/flows`) {
                return jsonResp({ items: [flow], nextCursor: null });
              }
              if (path === `/organizations/${orgId}/flows/${flowId}`) return jsonResp(flow);
              if (path === `/organizations/${orgId}/runs/run-cancelled-1`) {
                return jsonResp({
                  flowRunId: 'run-cancelled-1',
                  organizationId: orgId,
                  flowId,
                  status: 'CANCELLED',
                  enqueuedAt: '2026-06-01T00:00:00.000Z',
                  startedAt: '2026-06-01T00:00:01.000Z',
                  finishedAt: '2026-06-01T00:00:02.000Z',
                });
              }
              if (path === `/organizations/${orgId}/runs/run-cancelled-1/vertex-results`) return jsonResp([]);
              if (path === `/organizations/${orgId}/components` || path === `/admin/components`) {
                return jsonResp([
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
                return jsonResp({ draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
              }
              if (path.includes('/interface')) return jsonResp({ message: 'Not callable' }, 422);
              if (path.includes('/todos')) return jsonResp({ items: [], openCount: 0 });
              if (path.includes('/triggers')) return jsonResp([]);
              if (path.includes('/events')) {
                return new Response('', { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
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
        await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });

        await page.evaluate(
          (targetUrl) => {
            window.history.pushState({}, '', targetUrl);
            window.dispatchEvent(new PopStateEvent('popstate'));
          },
          `/flows/${FLOW_ID}?run=run-cancelled-1`,
        );
        const pill = page.getByTestId('pill-container');
        await expect(pill).toBeVisible({ timeout: 15_000 });

        // Make the canvas dirty by nudging the node with an arrow key so Save + Unsaved changes show.
        const node = page.locator('.react-flow__node').first();
        await expect(node).toBeVisible({ timeout: 10_000 });
        await node.click();
        await page.keyboard.press('ArrowRight');
        await expect(page.getByTestId('save-button')).toBeVisible({ timeout: 10_000 });
        await expect(page.getByTestId('run-cancelled-pill')).toBeVisible({ timeout: 10_000 });

        const metrics = await pill.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const parent = el.closest('[data-testid="canvas-toolbar-overlay"]')?.getBoundingClientRect();
          return {
            height: rect.height,
            width: rect.width,
            parentWidth: parent?.width ?? 0,
          };
        });

        expect(metrics.height).toBeLessThanOrEqual(52);
        if (metrics.parentWidth > 0) {
          expect(metrics.width).toBeLessThanOrEqual(metrics.parentWidth + 1);
        }
      });
    }
  }
});
