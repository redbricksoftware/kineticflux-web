import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Core mocked user journeys (no backend required):
//   1. First flow: open → publish → run test with prefilled sample → logs → inspect
//   2. Repair a failed run: logs → inspect failure → edit URL → save → re-run → succeed
//   3. Map nested data: paste nested JSON → guard Backspace/Delete → replace wire
//      → undo → disconnect → invalid rename errors → save & reopen persistence
//
// Intercepts XMLHttpRequest and EventSource inside the page via addInitScript
// so tests stay deterministic under VITE_USE_MOCKS=true (where MSW's service
// worker otherwise shadows page.route() and lacks consent/notifications/drift/
// runs-inspect endpoints). Auth login/profile/useraccess continue through MSW.
// ---------------------------------------------------------------------------

const ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const WH_ID = 'wh-vertex-1';
const DM_ID = 'dm-vertex-1';
const HTTP_ID = 'http-vertex-1';

const WEBHOOK_MANIFEST = {
  componentId: 'generic.webhook_trigger',
  vendor: 'generic',
  name: 'webhook_trigger',
  displayName: 'Webhook',
  description: 'Receives HTTP webhooks',
  icon: 'Webhook',
  category: 'TRIGGERS',
  kind: 'TRIGGER',
  version: 1,
  changelog: [],
  webhookSignature: true,
  inputs: [],
  outputs: [
    { name: 'body', displayName: 'Body', type: 'HANDLE', handleType: 'json' },
    { name: 'headers', displayName: 'Headers', type: 'HANDLE', handleType: 'json' },
    { name: 'query', displayName: 'Query', type: 'HANDLE', handleType: 'json' },
  ],
};

const DATA_MAPPER_MANIFEST = {
  componentId: 'core.data-mapper',
  vendor: 'core',
  name: 'data-mapper',
  displayName: 'Data Mapper',
  description: 'Maps fields from source to target JSON',
  icon: 'Shuffle',
  category: 'DATA',
  kind: 'ACTION',
  version: 1,
  changelog: [],
  inputs: [
    { name: 'source', displayName: 'Source', type: 'HANDLE', accepts: ['json'] },
    { name: 'config', displayName: 'Config', type: 'DATA_MAPPER_CONFIG', required: true },
  ],
  outputs: [
    { name: 'result', displayName: 'Result', type: 'HANDLE', handleType: 'json' },
  ],
};

const HTTP_MANIFEST = {
  componentId: 'generic.http_request',
  vendor: 'generic_http',
  vendorDisplayName: 'HTTP',
  name: 'http_request',
  displayName: 'HTTP Request',
  description: 'Makes an HTTP request',
  icon: 'Globe',
  category: 'CONNECTOR',
  kind: 'ACTION',
  version: 1,
  changelog: [],
  inputs: [
    { name: 'url', displayName: 'URL', type: 'STRING', required: true },
    { name: 'method', displayName: 'Method', type: 'DROPDOWN', options: ['GET', 'POST'], value: 'POST' },
    { name: 'body', displayName: 'Body', type: 'HANDLE', accepts: ['json'] },
  ],
  outputs: [
    { name: 'body', displayName: 'Body', type: 'HANDLE', handleType: 'json' },
  ],
};

interface MockGraph {
  nodes: Array<{
    id: string;
    type: string;
    position: { x: number; y: number };
    data: Record<string, unknown>;
  }>;
  edges: Array<{
    id: string;
    source: string;
    sourceHandle?: string;
    target: string;
    targetHandle?: string;
  }>;
  viewport: { x: number; y: number; zoom: number };
}

interface MockFlowState {
  flowId: string;
  name: string;
  draftVersionId: string;
  publishedVersionId: string | null;
  versionCounter: number;
  draftData: MockGraph;
  publishedData: MockGraph | null;
}

interface MockRunState {
  flowRunId: string;
  organizationId: string;
  flowId: string;
  status: 'SUCCEEDED' | 'FAILED';
  kind: 'FULL';
  triggeredBy: string;
  enqueuedAt: string;
  startedAt: string;
  finishedAt: string;
  totalCostMicros: string;
  error: { type: string; message: string; details?: { vertexId?: string } } | null;
  vertexResults: Array<Record<string, unknown>>;
}

interface SeedState {
  flows: MockFlowState[];
  runs: MockRunState[];
}

function emptyDataMapperConfig() {
  return {
    mode: 'manual',
    source: { kind: 'manual', inferred: { kind: 'object', optional: false, fields: {} } },
    target: { kind: 'manual', inferred: { kind: 'object', optional: false, fields: {} } },
    mappings: [],
    dynamicFields: [],
    outputMode: 'single',
    errorMode: 'fail',
    cacheMode: 'always',
  };
}

function flowGraphWithMapper(httpUrl: string): MockGraph {
  return {
    nodes: [
      {
        id: WH_ID,
        type: 'component',
        position: { x: 80, y: 180 },
        data: { componentId: 'generic.webhook_trigger', componentVersion: 1 },
      },
      {
        id: DM_ID,
        type: 'component',
        position: { x: 420, y: 180 },
        data: {
          componentId: 'core.data-mapper',
          componentVersion: 1,
          config: {
            mode: 'manual',
            source: {
              kind: 'sample',
              data: { customer: { name: 'Ada', amount: 42 } },
              inferred: {
                kind: 'object',
                optional: false,
                fields: {
                  customer: {
                    kind: 'object',
                    optional: false,
                    fields: {
                      name: { kind: 'scalar', scalarType: 'string', optional: false },
                      amount: { kind: 'scalar', scalarType: 'number', optional: false },
                    },
                  },
                },
              },
            },
            target: {
              kind: 'manual',
              inferred: {
                kind: 'object',
                optional: false,
                fields: {
                  customerName: { kind: 'scalar', scalarType: 'string', optional: false },
                },
              },
            },
            mappings: [
              {
                id: 'map-1',
                scope: '$',
                sourcePath: '$.customer.name',
                targetPath: '$.customerName',
                transforms: [],
              },
            ],
            dynamicFields: [],
            outputMode: 'single',
            errorMode: 'fail',
            cacheMode: 'always',
          },
        },
      },
      {
        id: HTTP_ID,
        type: 'component',
        position: { x: 780, y: 180 },
        data: { componentId: 'generic.http_request', componentVersion: 1, url: httpUrl, method: 'POST' },
      },
    ],
    edges: [
      { id: 'e-wh-dm', source: WH_ID, sourceHandle: 'body', target: DM_ID, targetHandle: 'source' },
      { id: 'e-dm-http', source: DM_ID, sourceHandle: 'result', target: HTTP_ID, targetHandle: 'body' },
    ],
    viewport: { x: 0, y: 0, zoom: 0.9 },
  };
}

function makeRun(flowId: string, runId: string, httpUrl: string, triggeredBy: string): MockRunState {
  const now = new Date().toISOString();
  const failed = httpUrl.includes('503') || !httpUrl.startsWith('http');
  return {
    flowRunId: runId,
    organizationId: ORG_ID,
    flowId,
    status: failed ? 'FAILED' : 'SUCCEEDED',
    kind: 'FULL',
    triggeredBy,
    enqueuedAt: now,
    startedAt: now,
    finishedAt: now,
    totalCostMicros: '0',
    error: failed
      ? {
          type: 'EngineError',
          message: `HTTP POST ${httpUrl} returned status 503`,
          details: { vertexId: HTTP_ID },
        }
      : null,
    vertexResults: [
      {
        flowRunId: runId,
        vertexId: WH_ID,
        componentId: 'generic.webhook_trigger',
        status: 'BUILT',
        durationMs: 2,
        startedAt: now,
        finishedAt: now,
        error: null,
      },
      {
        flowRunId: runId,
        vertexId: DM_ID,
        componentId: 'core.data-mapper',
        status: 'BUILT',
        durationMs: 4,
        startedAt: now,
        finishedAt: now,
        error: null,
      },
      {
        flowRunId: runId,
        vertexId: HTTP_ID,
        componentId: 'generic.http_request',
        status: failed ? 'FAILED' : 'BUILT',
        durationMs: 35,
        startedAt: now,
        finishedAt: now,
        error: failed
          ? { type: 'EngineError', message: `HTTP POST ${httpUrl} returned status 503` }
          : null,
      },
    ],
  };
}

async function installMockBackend(page: Page, seed: SeedState): Promise<void> {
  await page.addInitScript(
    ({ orgId, whId, dmId, httpId, manifests, initial }) => {
      const state = {
        flows: new Map(initial.flows.map((f: MockFlowState) => [f.flowId, structuredClone(f)])),
        runs: structuredClone(initial.runs) as MockRunState[],
        lastRunPayload: null as Record<string, unknown> | null,
      };
      (window as unknown as Record<string, unknown>)['__mockState'] = state;

      const toFlowDetail = (f: MockFlowState) => {
        const now = new Date().toISOString();
        return {
          flowId: f.flowId,
          organizationId: orgId,
          name: f.name,
          description: null,
          icon: null,
          gradient: null,
          isActive: true,
          isLocked: false,
          lockedByUserId: null,
          lockedAt: null,
          draftVersionId: f.draftVersionId,
          publishedVersionId: f.publishedVersionId,
          autoDiagnoseEnabled: false,
          autoDiagnoseCooldownHours: 1,
          createdAt: now,
          updatedAt: now,
          draftVersion: { flowVersionId: f.draftVersionId, flowId: f.flowId, versionNumber: f.versionCounter, data: f.draftData, createdAt: now },
          publishedVersion:
            f.publishedData && f.publishedVersionId
              ? { flowVersionId: f.publishedVersionId, flowId: f.flowId, versionNumber: f.versionCounter, data: f.publishedData, createdAt: now }
              : null,
        };
      };

      const toFlowRow = (f: MockFlowState) => {
        const now = new Date().toISOString();
        return {
          flowId: f.flowId,
          organizationId: orgId,
          name: f.name,
          description: null,
          icon: null,
          gradient: null,
          isActive: true,
          basedOnTemplateId: null,
          createdAt: now,
          updatedAt: now,
          componentIds: f.draftData.nodes.map((n) => String(n.data['componentId'] ?? '')),
          flowFailureContact: null,
        };
      };

      const buildRun = (flowId: string, runId: string, httpUrl: string, triggeredBy: string): MockRunState => {
        const now = new Date().toISOString();
        const failed = httpUrl.includes('503') || !httpUrl.startsWith('http');
        return {
          flowRunId: runId,
          organizationId: orgId,
          flowId,
          status: failed ? 'FAILED' : 'SUCCEEDED',
          kind: 'FULL',
          triggeredBy,
          enqueuedAt: now,
          startedAt: now,
          finishedAt: now,
          totalCostMicros: '0',
          error: failed
            ? {
                type: 'EngineError',
                message: `HTTP POST ${httpUrl} returned status 503`,
                details: { vertexId: httpId },
              }
            : null,
          vertexResults: [
            { flowRunId: runId, vertexId: whId, componentId: 'generic.webhook_trigger', status: 'BUILT', durationMs: 2, startedAt: now, finishedAt: now, error: null },
            { flowRunId: runId, vertexId: dmId, componentId: 'core.data-mapper', status: 'BUILT', durationMs: 4, startedAt: now, finishedAt: now, error: null },
            {
              flowRunId: runId,
              vertexId: httpId,
              componentId: 'generic.http_request',
              status: failed ? 'FAILED' : 'BUILT',
              durationMs: 35,
              startedAt: now,
              finishedAt: now,
              error: failed ? { type: 'EngineError', message: `HTTP POST ${httpUrl} returned status 503` } : null,
            },
          ],
        };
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

        // Handle /auth/login so the decoded JWT carries FLOW_PUBLISH (the
        // shared mock fixture omits it on OWNER); other /auth/* routes use MSW.
        const ownerPermissions = [
          'ORGANIZATION_READ',
          'ORGANIZATION_UPDATE',
          'FLOW_READ',
          'FLOW_EDIT',
          'FLOW_EXECUTE',
          'FLOW_PUBLISH',
          'FLOW_DELETE',
          'MEMBERSHIP_MANAGE',
          'SECRET_MANAGE',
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
        if (path.startsWith('/auth/')) {
          return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
        }

        if (path.includes('/consent/pending')) return respond(200, []);
        if (path.includes('/notifications/unread-count')) return respond(200, { count: 0 });
        if (path.includes('/notifications')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/components') && !path.includes('component-drift')) return respond(200, manifests);
        if (path.includes('/component-drift')) return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
        if (path.includes('/flow-drift-summary')) return respond(200, { items: [] });
        if (path === '/connectors' || path === `/organizations/${orgId}/connectors`) return respond(200, []);
        if (path.includes('/templates')) return respond(200, []);
        if (path.includes('/deliveries')) return respond(200, { deliveries: [] });
        if (path.includes('/triggers')) {
          const m = path.match(/\/flows\/([^/]+)\/triggers/);
          return respond(200, [{ triggerId: 'trig-1', vertexId: whId, flowId: m?.[1] ?? '', type: 'webhook', enabled: true }]);
        }
        if (path.includes('/todos')) return respond(200, []);
        if (path.includes('/interface')) return respond(200, { inputs: [], outputs: [] });
        if (path.includes('/diagnoses')) return respond(200, []);
        if (path.includes('/runs/flow-filter-options')) {
          return respond(200, [...state.flows.values()].map((f) => ({ flowId: f.flowId, name: f.name, deletedAt: null })));
        }

        if (path === `/organizations/${orgId}/flows` && method === 'GET') {
          return respond(200, { items: [...state.flows.values()].map(toFlowRow), nextCursor: null });
        }
        const publishMatch = path.match(new RegExp(`^/organizations/${orgId}/flows/([^/]+)/publish$`));
        if (publishMatch && method === 'POST') {
          const flow = state.flows.get(publishMatch[1]!);
          if (!flow) return respond(404, { message: 'Not found' });
          flow.versionCounter += 1;
          flow.publishedVersionId = `ver-${flow.versionCounter}`;
          flow.draftVersionId = flow.publishedVersionId;
          flow.publishedData = structuredClone(flow.draftData);
          return respond(200, {
            flowId: flow.flowId,
            publishedVersionId: flow.publishedVersionId,
            publishedVersionNumber: flow.versionCounter,
            publishedAt: new Date().toISOString(),
            warnings: [],
          });
        }
        const runPostMatch = path.match(new RegExp(`^/organizations/${orgId}/flows/([^/]+)/runs$`));
        if (runPostMatch && method === 'POST') {
          const flow = state.flows.get(runPostMatch[1]!);
          if (!flow) return respond(404, { message: 'Not found' });
          const payload = typeof body === 'string' && body ? (JSON.parse(body) as Record<string, unknown>) : {};
          state.lastRunPayload = payload;
          const httpNode = flow.draftData.nodes.find((n) => n.id === httpId);
          const httpUrl = String(httpNode?.data['url'] ?? 'https://postman-echo.com/post');
          const run = buildRun(flow.flowId, `run-${state.runs.length + 1}`, httpUrl, String(payload['triggeredBy'] ?? 'API'));
          state.runs.unshift(run);
          return respond(201, { flowRunId: run.flowRunId });
        }
        const flowMatch = path.match(new RegExp(`^/organizations/${orgId}/flows/([^/]+)$`));
        if (flowMatch) {
          const flow = state.flows.get(flowMatch[1]!);
          if (!flow) return respond(404, { message: 'Not found' });
          if (method === 'GET') return respond(200, toFlowDetail(flow));
          if (method === 'PATCH') {
            const payload = typeof body === 'string' && body ? (JSON.parse(body) as { name?: string; data?: MockGraph }) : {};
            if (typeof payload.name === 'string') flow.name = payload.name;
            if (payload.data) flow.draftData = payload.data;
            flow.versionCounter += 1;
            flow.draftVersionId = `ver-${flow.versionCounter}`;
            return respond(200, toFlowDetail(flow));
          }
        }
        if (path === `/organizations/${orgId}/runs` && method === 'GET') {
          const flowFilter = parsed.searchParams.get('flowId');
          const list = flowFilter ? state.runs.filter((r) => r.flowId === flowFilter) : state.runs;
          return respond(200, list);
        }
        const runSubMatch = path.match(new RegExp(`^/organizations/${orgId}/runs/([^/]+)(?:/([^/]+))?$`));
        if (runSubMatch) {
          const run = state.runs.find((r) => r.flowRunId === runSubMatch[1]);
          if (!run) return respond(404, { message: 'Not found' });
          const sub = runSubMatch[2];
          if (!sub) return respond(200, run);
          if (sub === 'vertex-results') return respond(200, run.vertexResults);
          if (sub === 'error') return respond(200, { error: run.error });
          if (sub === 'artifacts') return respond(200, []);
          if (sub === 'dropped-usage') return respond(200, []);
          if (sub === 'step-trace') return respond(200, '');
        }

        return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
      };

      // Stub EventSource cleanly so SSE run streams emit no console errors.
      class MockEventSource extends EventTarget {
        readyState = 1;
        url: string;
        constructor(url: string) {
          super();
          this.url = url;
          setTimeout(() => {
            this.dispatchEvent(new Event('open'));
          }, 0);
        }
        close() {
          this.readyState = 2;
        }
      }
      (window as unknown as Record<string, unknown>)['EventSource'] = MockEventSource;
    },
    {
      orgId: ORG_ID,
      whId: WH_ID,
      dmId: DM_ID,
      httpId: HTTP_ID,
      manifests: [WEBHOOK_MANIFEST, DATA_MAPPER_MANIFEST, HTTP_MANIFEST],
      initial: seed,
    },
  );
}

async function signIn(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/email or username/i).fill('bryce@acme.com');
  await page.getByLabel(/password/i).fill('password');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });
}

test.describe('Core user journeys (mocked)', () => {
  test('first flow: publish, run test with prefilled sample, verify Test badge and inspect run', async ({ page }) => {
    const flowId = 'flow-first-1';
    await installMockBackend(page, {
      flows: [
        {
          flowId,
          name: 'Order Echo Flow',
          draftVersionId: 'ver-1',
          publishedVersionId: null,
          versionCounter: 1,
          draftData: flowGraphWithMapper('https://postman-echo.com/post'),
          publishedData: null,
        },
      ],
      runs: [],
    });
    await signIn(page);

    await page.getByRole('link', { name: /^Flows/i }).click();
    await expect(page).toHaveURL(/\/flows$/);
    await page.getByTestId(`flow-row-${flowId}`).click();
    await expect(page).toHaveURL(new RegExp(`/flows/${flowId}$`));
    await expect(page.getByTestId('flow-canvas-drop')).toBeVisible({ timeout: 15_000 });

    // Publish the draft
    await page.getByTestId('publish-button').click();
    await page.getByRole('dialog').getByRole('button', { name: /publish/i }).click();
    await expect(page.getByTestId('pill-status-chip')).toHaveText(/Published/i, { timeout: 10_000 });

    // Open Run test dialog, confirm prefill from Data Mapper sample, submit
    await page.getByTestId('test-run-button').click();
    const runDialog = page.getByRole('dialog');
    await expect(runDialog).toContainText('Body of the webhook');
    await expect(runDialog.locator('textarea')).toHaveValue(/Ada/);
    await runDialog.getByRole('button', { name: /run test/i }).click();

    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __mockState: { lastRunPayload: unknown } }).__mockState.lastRunPayload),
      )
      .toMatchObject({
        mode: 'test',
        triggeredBy: 'MANUAL_UI',
        inputs: {
          [WH_ID]: {
            body: { customer: { name: 'Ada', amount: 42 } },
            headers: {},
            query: {},
          },
        },
      });

    // Navigate to Runs & Logs, verify "Test" trigger badge, and click flow name link directly
    await page.getByRole('link', { name: /runs & logs/i }).click();
    await expect(page).toHaveURL(/\/logs$/);
    const runRow = page.getByTestId('run-row-run-1');
    await expect(runRow).toContainText('Order Echo Flow');
    await expect(runRow).toContainText('Test');
    await runRow.getByRole('link', { name: 'Order Echo Flow' }).click();
    await expect(page).toHaveURL(new RegExp(`/organizations/${ORG_ID}/runs/run-1/inspect$`));
    await expect(page.getByText(/completed/i).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/triggered by\s*test/i).first()).toBeVisible();
  });

  test('repair a failed run: inspect failure from logs, fix URL, re-run to succeed', async ({ page }) => {
    const flowId = 'flow-repair-1';
    const failedRun = makeRun(flowId, 'run-fail-1', 'https://postman-echo.com/status/503', 'MANUAL_UI');
    await installMockBackend(page, {
      flows: [
        {
          flowId,
          name: 'Flaky HTTP Flow',
          draftVersionId: 'ver-1',
          publishedVersionId: 'ver-1',
          versionCounter: 1,
          draftData: flowGraphWithMapper('https://postman-echo.com/status/503'),
          publishedData: flowGraphWithMapper('https://postman-echo.com/status/503'),
        },
      ],
      runs: [failedRun],
    });
    await signIn(page);

    await page.getByRole('link', { name: /runs & logs/i }).click();
    await expect(page).toHaveURL(/\/logs$/);

    const failedRow = page.getByTestId('run-row-run-fail-1');
    await expect(failedRow).toContainText('503');
    await failedRow.getByRole('link', { name: 'Flaky HTTP Flow' }).click();
    await expect(page).toHaveURL(new RegExp(`/organizations/${ORG_ID}/runs/run-fail-1/inspect$`));
    await expect(page.getByText(/503/).first()).toBeVisible({ timeout: 10_000 });

    // Open the flow in editor, fix the HTTP URL, save, and re-run test
    await page.getByRole('link', { name: /edit|open flow/i }).first().click();
    await expect(page).toHaveURL(new RegExp(`/flows/${flowId}$`));
    await expect(page.getByTestId('flow-canvas-drop')).toBeVisible({ timeout: 15_000 });

    const urlInput = page.locator('input[value="https://postman-echo.com/status/503"]');
    if ((await urlInput.count()) > 0) {
      await urlInput.first().fill('https://postman-echo.com/post');
    } else {
      await page.getByText('HTTP Request').first().click();
      await page.getByLabel(/url/i).first().fill('https://postman-echo.com/post');
    }

    await page.getByTestId('save-button').click();
    await expect
      .poll(() =>
        page.evaluate(
          ({ fid, hid }) => {
            const st = (window as unknown as { __mockState: { flows: Map<string, MockFlowState> } }).__mockState;
            return st.flows.get(fid)?.draftData.nodes.find((n) => n.id === hid)?.data['url'];
          },
          { fid: flowId, hid: HTTP_ID },
        ),
      )
      .toBe('https://postman-echo.com/post');

    await page.getByTestId('test-run-button').click();
    await page.getByRole('dialog').getByRole('button', { name: /run test/i }).click();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __mockState: { runs: MockRunState[] } }).__mockState.runs[0]?.status),
      )
      .toBe('SUCCEEDED');
  });

  test('map nested data: guard keys, replace wire, undo, disconnect, and inline rename errors', async ({ page }) => {
    const flowId = 'flow-mapper-1';
    const graph = flowGraphWithMapper('https://postman-echo.com/post');
    graph.nodes[1]!.data['config'] = emptyDataMapperConfig();
    await installMockBackend(page, {
      flows: [
        {
          flowId,
          name: 'Nested Mapper Flow',
          draftVersionId: 'ver-1',
          publishedVersionId: null,
          versionCounter: 1,
          draftData: graph,
          publishedData: null,
        },
      ],
      runs: [],
    });
    await signIn(page);

    await page.getByRole('link', { name: /^Flows/i }).click();
    await page.getByTestId(`flow-row-${flowId}`).click();
    await expect(page.getByTestId('open-data-mapper')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('open-data-mapper').click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Paste nested JSON sample
    await dialog.getByRole('button', { name: /paste a sample json payload/i }).click();
    const pasteDialog = page.getByRole('dialog').last();
    await pasteDialog.locator('textarea').fill(
      JSON.stringify({
        customer: { name: 'Ada', address: { city: 'London' } },
        total: 42,
      }),
    );
    await pasteDialog.getByRole('button', { name: 'Use as source' }).click();

    // Backspace and Delete inside the modal must not delete the Data Mapper node
    await dialog.getByRole('heading').first().click();
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Delete');
    await expect(dialog).toBeVisible();

    // Add two target fields and rename them
    await dialog.getByRole('button', { name: /add field/i }).click();
    await dialog.getByTestId('field-name-newField').fill('customerName');
    await dialog.getByRole('button', { name: /add field/i }).click();
    await dialog.getByTestId('field-name-newField').fill('city');

    // Duplicate name error restores prior name on blur
    const targetInput = dialog.getByTestId('field-name-customerName');
    await targetInput.click();
    await targetInput.fill('city');
    await expect(dialog.getByRole('alert')).toContainText(/already exists/i);
    await targetInput.blur();
    await expect(dialog.getByTestId('field-name-customerName')).toHaveValue('customerName');

    // Reserved name error restores prior name on blur
    await targetInput.click();
    await targetInput.fill('constructor');
    await expect(dialog.getByRole('alert')).toContainText(/cannot be used/i);
    await targetInput.blur();
    await expect(dialog.getByTestId('field-name-customerName')).toHaveValue('customerName');

    // Map customer.name → customerName via keyboard, then replace with total and Undo
    await dialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.customer.name"]').press('Enter');
    await dialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.customerName"]').press('Enter');
    await expect(dialog.getByTestId('disconnect-field-customerName')).toBeVisible();

    await dialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.total"]').press('Enter');
    await dialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.customerName"]').press('Enter');
    await expect(dialog.getByTestId('pillchain-remove')).toHaveCount(1);

    await dialog.getByTestId('mapper-undo').click();
    await expect(dialog.getByTestId('disconnect-field-customerName')).toBeVisible();

    // Disconnect at target field without removing the field, then re-map cleanly
    await dialog.getByTestId('disconnect-field-customerName').click();
    await expect(dialog.getByTestId('field-name-customerName')).toBeVisible();
    await expect(dialog.getByTestId('disconnect-field-customerName')).toHaveCount(0);

    await dialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.customer.name"]').press('Enter');
    await dialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.customerName"]').press('Enter');

    await dialog.getByTestId('modal-save').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('open-data-mapper').first()).toBeVisible();

    // Reopen and confirm mapping persisted
    await page.getByTestId('open-data-mapper').first().click();
    await expect(page.getByRole('dialog').getByTestId('disconnect-field-customerName')).toBeVisible();
  });
});
