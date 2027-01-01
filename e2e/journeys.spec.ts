import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Core mocked user journeys (no backend required):
//   1. First flow: empty canvas → add steps → connect → map → publish → run test → logs → inspect
//   2. Repair a failed run: logs → inspect failure → edit URL → save → re-run → UI shows success
//   3. Map nested data: paste nested JSON → guard Backspace/Delete → replace wire
//      → undo (assert restored value) → disconnect → map nested city → save & reopen
//
// Intercepts XMLHttpRequest, fetch (SSE run events), and EventSource inside
// the page via addInitScript so tests stay deterministic under VITE_USE_MOCKS=true
// (where MSW's service worker otherwise shadows page.route() and lacks
// consent/notifications/drift/runs-inspect endpoints). Auth login/profile/
// useraccess continue through MSW.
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
  category: 'TRIGGER',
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
  category: 'LOGIC',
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

      const buildRun = (flow: MockFlowState, runId: string, triggeredBy: string): MockRunState => {
        const now = new Date().toISOString();
        const httpNode = flow.draftData.nodes.find((n) => n.data['componentId'] === 'generic.http_request');
        const httpUrl = String(httpNode?.data['url'] ?? 'https://postman-echo.com/post');
        const failed = httpUrl.includes('503') || !httpUrl.startsWith('http');
        return {
          flowRunId: runId,
          organizationId: orgId,
          flowId: flow.flowId,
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
                details: { vertexId: httpNode?.id ?? httpId },
              }
            : null,
          vertexResults: flow.draftData.nodes.map((n) => {
            const compId = String(n.data['componentId'] ?? '');
            const isHttp = n.id === httpNode?.id;
            return {
              flowRunId: runId,
              vertexId: n.id,
              componentId: compId,
              status: isHttp && failed ? 'FAILED' : 'BUILT',
              durationMs: isHttp ? 35 : compId === 'generic.webhook_trigger' ? 2 : 4,
              startedAt: now,
              finishedAt: now,
              error: isHttp && failed ? { type: 'EngineError', message: `HTTP POST ${httpUrl} returned status 503` } : null,
            };
          }),
        };
      };

      const unusedIds = [whId, dmId];
      void unusedIds;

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
        if (path === `/organizations/${orgId}/dashboard/kpis` && method === 'GET') {
          const zero = { current: 0, previous: 0, deltaPct: 0, deltaDirection: 'FLAT' };
          return respond(200, {
            activeConnectors: zero,
            eventsPerMin: zero,
            errorRatePct: zero,
            avgLatencyMs: zero,
            slaCompliancePct: zero,
          });
        }
        if (path.includes('/components') && !path.includes('component-drift')) return respond(200, manifests);
        if (path.includes('/component-drift')) return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
        if (path.includes('/flow-drift-summary')) return respond(200, { items: [] });
        if (path === '/connectors' || path === `/organizations/${orgId}/connectors`) return respond(200, []);
        if (path.includes('/templates')) return respond(200, []);
        if (path.includes('/deliveries')) return respond(200, { deliveries: [] });
        if (path.includes('/triggers')) {
          const m = path.match(/\/flows\/([^/]+)\/triggers/);
          const fid = m?.[1] ?? '';
          const flow = state.flows.get(fid);
          const whNode = flow?.draftData.nodes.find((n) => n.data['componentId'] === 'generic.webhook_trigger');
          if (!whNode) return respond(200, []);
          return respond(200, [{ triggerId: 'trig-1', vertexId: whNode.id, flowId: fid, type: 'webhook', enabled: true }]);
        }
        const latestOutputMatch = path.match(new RegExp(`^/organizations/${orgId}/flows/([^/]+)/vertices/([^/]+)/latest-output$`));
        if (latestOutputMatch && method === 'GET') {
          return respond(200, { output: null, flowRunId: null, capturedAt: null });
        }
        const versionsListMatch = path.match(new RegExp(`^/organizations/${orgId}/flows/([^/]+)/versions$`));
        if (versionsListMatch && method === 'GET') {
          const flow = state.flows.get(versionsListMatch[1]!);
          if (!flow) return respond(404, { message: 'Not found' });
          return respond(200, {
            items: [
              {
                flowVersionId: flow.draftVersionId,
                flowId: flow.flowId,
                versionNumber: flow.versionCounter,
                createdAt: new Date().toISOString(),
                createdByUserId: '33333333-3333-3333-3333-333333333333',
              },
            ],
            hasMore: false,
          });
        }
        const versionDetailMatch = path.match(new RegExp(`^/organizations/${orgId}/flows/([^/]+)/versions/([^/]+)$`));
        if (versionDetailMatch && method === 'GET') {
          const flow = state.flows.get(versionDetailMatch[1]!);
          if (!flow) return respond(404, { message: 'Not found' });
          return respond(200, {
            flowVersionId: versionDetailMatch[2]!,
            flowId: flow.flowId,
            versionNumber: flow.versionCounter,
            data: flow.draftData,
            createdAt: new Date().toISOString(),
          });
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
          const run = buildRun(flow, `run-${state.runs.length + 1}`, String(payload['triggeredBy'] ?? 'API'));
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
          if (sub === 'chain') {
            return respond(200, [
              {
                flowRunId: run.flowRunId,
                parentFlowRunId: null,
                kind: run.kind,
                status: run.status,
                enqueuedAt: run.enqueuedAt,
                startedAt: run.startedAt,
                finishedAt: run.finishedAt,
              },
            ]);
          }
        }

        return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
      };

      // Intercept fetch for SSE streams used by @microsoft/fetch-event-source.
      const origFetch = window.fetch.bind(window);
      const eventsPattern = new RegExp(`^/organizations/${orgId}/runs/([^/]+)/events$`);
      const notificationsStreamPath = `/organizations/${orgId}/notifications/stream`;
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        let parsed: URL;
        try {
          parsed = new URL(rawUrl, window.location.origin);
        } catch {
          return origFetch(input, init);
        }
        if (parsed.pathname === notificationsStreamPath) {
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              const onAbort = () => {
                try { controller.close(); } catch { /* already closed */ }
              };
              init?.signal?.addEventListener('abort', onAbort, { once: true });
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          });
        }
        const eventsMatch = parsed.pathname.match(eventsPattern);
        if (eventsMatch) {
          const run = state.runs.find((r) => r.flowRunId === eventsMatch[1]);
          if (!run) {
            return new Response(JSON.stringify({ message: 'Not found' }), {
              status: 404,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          const encoder = new TextEncoder();
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              const now = Date.now();
              let seq = 1;
              const emit = (payload: Record<string, unknown>) => {
                controller.enqueue(encoder.encode(`id: ${seq++}\ndata: ${JSON.stringify(payload)}\n\n`));
              };
              emit({ type: 'run-started', flowRunId: run.flowRunId, ts: now });
              for (const vr of run.vertexResults) {
                const vertexId = String(vr['vertexId'] ?? '');
                const status = String(vr['status'] ?? '');
                if (status === 'FAILED') {
                  emit({
                    type: 'vertex-failed',
                    flowRunId: run.flowRunId,
                    vertexId,
                    ts: now,
                    error: vr['error'] ?? { type: 'EngineError', message: 'Failed' },
                  });
                } else {
                  emit({
                    type: 'vertex-built',
                    flowRunId: run.flowRunId,
                    vertexId,
                    ts: now,
                  });
                }
              }
              emit({ type: 'run-finished', flowRunId: run.flowRunId, status: run.status, ts: now });
              controller.close();
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          });
        }
        return origFetch(input, init);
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

async function connectHandles(
  page: Page,
  from: ReturnType<Page['locator']>,
  to: ReturnType<Page['locator']>,
): Promise<void> {
  await from.scrollIntoViewIfNeeded();
  await to.scrollIntoViewIfNeeded();
  const fromBox = await from.boundingBox();
  const toBox = await to.boundingBox();
  if (!fromBox || !toBox) {
    throw new Error('Could not resolve handle bounding boxes for connection');
  }
  await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 12 });
  await page.mouse.up();
}

test.describe('Core user journeys (mocked)', () => {
  let unmocked501s: string[] = [];

  test.beforeEach(({ page }) => {
    unmocked501s = [];
    page.on('response', (res) => {
      if (res.status() === 501) {
        unmocked501s.push(`${res.request().method()} ${res.url()}`);
      }
    });
  });

  test.afterEach(() => {
    expect(unmocked501s, 'No unmocked API routes should return HTTP 501').toEqual([]);
  });

  test('first flow: build from empty canvas, connect, map, publish, run test and inspect run', async ({ page }) => {
    const flowId = 'flow-first-1';
    await installMockBackend(page, {
      flows: [
        {
          flowId,
          name: 'Order Echo Flow',
          draftVersionId: 'ver-1',
          publishedVersionId: null,
          versionCounter: 1,
          draftData: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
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
    await expect(page.locator('.react-flow__node')).toHaveCount(0);

    // Open the palette and add Webhook, Data Mapper, and HTTP Request
    await page.getByRole('button', { name: /triggers/i }).click();
    await page.locator('button[data-component-id="generic.webhook_trigger"]').click();
    await page.locator('button[data-component-id="core.data-mapper"]').click();
    await page.locator('button[data-component-id="generic.http_request"]').click();
    await page.keyboard.press('Escape');

    await expect(page.locator('.react-flow__node')).toHaveCount(3);
    await page.locator('.react-flow__controls-fitview').click();

    const webhookNode = page.locator('.react-flow__node', { hasText: 'Webhook' });
    const dmNode = page.locator('.react-flow__node', { hasText: 'Data Mapper' });
    const httpNode = page.locator('.react-flow__node', { hasText: 'HTTP Request' });

    // Wire Webhook.body → DataMapper.source and DataMapper.result → HTTP.body
    await connectHandles(
      page,
      webhookNode.locator('.react-flow__handle.source[data-handleid="body"]'),
      dmNode.locator('.react-flow__handle.target[data-handleid="source"]'),
    );
    await connectHandles(
      page,
      dmNode.locator('.react-flow__handle.source[data-handleid="result"]'),
      httpNode.locator('.react-flow__handle.target[data-handleid="body"]'),
    );
    await expect(page.locator('.react-flow__edge')).toHaveCount(2);

    // Configure Data Mapper with sample JSON and a mapping
    await dmNode.getByTestId('open-data-mapper').click();
    const dmDialog = page.getByRole('dialog');
    await expect(dmDialog).toBeVisible();
    await dmDialog.getByTestId('source-paste-sample').click();
    const pasteDialog = page.getByRole('dialog').last();
    await pasteDialog.locator('textarea').fill(JSON.stringify({ customer: { name: 'Ada', amount: 42 } }));
    await pasteDialog.getByRole('button', { name: 'Use as source' }).click();
    await dmDialog.getByRole('button', { name: /add field/i }).click();
    await dmDialog.getByTestId('field-name-newField').fill('customerName');
    await dmDialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.customer.name"]').press('Enter');
    await dmDialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.customerName"]').press('Enter');
    await dmDialog.getByTestId('modal-save').click();
    await expect(dmDialog).toBeHidden();

    // Configure HTTP Request URL
    await httpNode.locator('[data-input-row][data-input-name="url"] input').fill('https://postman-echo.com/post');

    // Save the flow draft and verify all 3 nodes + 2 edges are stored
    await page.getByTestId('save-button').click();
    await expect
      .poll(() =>
        page.evaluate((fid) => {
          const st = (window as unknown as { __mockState: { flows: Map<string, MockFlowState> } }).__mockState;
          const draft = st.flows.get(fid)?.draftData;
          return { nodes: draft?.nodes.length ?? 0, edges: draft?.edges.length ?? 0 };
        }, flowId),
      )
      .toEqual({ nodes: 3, edges: 2 });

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

    const createdWhId = await page.evaluate((fid) => {
      const st = (window as unknown as { __mockState: { flows: Map<string, MockFlowState> } }).__mockState;
      return st.flows.get(fid)?.draftData.nodes.find((n) => n.data['componentId'] === 'generic.webhook_trigger')?.id ?? '';
    }, flowId);
    expect(createdWhId).toBeTruthy();

    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __mockState: { lastRunPayload: unknown } }).__mockState.lastRunPayload),
      )
      .toMatchObject({
        mode: 'test',
        triggeredBy: 'MANUAL_UI',
        inputs: {
          [createdWhId]: {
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

    const urlInput = page.locator('[data-input-row][data-input-name="url"] input');
    await expect(urlInput).toHaveValue('https://postman-echo.com/status/503');
    await urlInput.fill('https://postman-echo.com/post');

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

    // Verify success on the visible canvas via streamed SSE status
    await expect(page.locator('[data-status="built"]')).toHaveCount(3, { timeout: 10_000 });

    // Also verify the new run appears as completed on Logs and Inspect pages
    await page.getByRole('link', { name: /runs & logs/i }).click();
    await expect(page).toHaveURL(/\/logs$/);
    const newRunRow = page.getByTestId('run-row-run-2');
    await expect(newRunRow).toBeVisible({ timeout: 10_000 });
    await expect(newRunRow).toContainText('Flaky HTTP Flow');
    await expect(newRunRow).not.toContainText('503');
    await newRunRow.getByRole('link', { name: 'Flaky HTTP Flow' }).click();
    await expect(page).toHaveURL(new RegExp(`/organizations/${ORG_ID}/runs/run-2/inspect$`));
    await expect(page.getByText(/completed/i).first()).toBeVisible({ timeout: 10_000 });
  });

  test('map nested data: guard keys, replace wire, undo, disconnect, and persist nested mappings', async ({ page }) => {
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

    // Open preview pane so every mapping and undo is verified by actual output
    await dialog.getByTestId('toolbar-preview-toggle').click();
    const previewOutput = dialog.locator('pre').last();

    // Map customer.name → customerName via keyboard, then replace with total and Undo
    await dialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.customer.name"]').press('Enter');
    await dialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.customerName"]').press('Enter');
    await expect(dialog.getByTestId('disconnect-field-customerName')).toBeVisible();
    await expect(previewOutput).toContainText('"customerName": "Ada"');

    await dialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.total"]').press('Enter');
    await dialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.customerName"]').press('Enter');
    await expect(dialog.getByTestId('pillchain-remove')).toHaveCount(1);
    await expect(previewOutput).toContainText('"customerName": 42');

    await dialog.getByTestId('mapper-undo').click();
    await expect(dialog.getByTestId('disconnect-field-customerName')).toBeVisible();
    await expect(previewOutput).toContainText('"customerName": "Ada"');
    await expect(previewOutput).not.toContainText('"customerName": 42');

    // Disconnect at target field without removing the field
    await dialog.getByTestId('disconnect-field-customerName').click();
    await expect(dialog.getByTestId('field-name-customerName')).toBeVisible();
    await expect(dialog.getByTestId('disconnect-field-customerName')).toHaveCount(0);
    await expect(previewOutput).not.toContainText('"customerName"');

    // Re-map customer.name → customerName and map nested customer.address.city → city
    await dialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.customer.name"]').press('Enter');
    await dialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.customerName"]').press('Enter');
    await dialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.customer.address.city"]').press('Enter');
    await dialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.city"]').press('Enter');
    await expect(previewOutput).toContainText('"customerName": "Ada"');
    await expect(previewOutput).toContainText('"city": "London"');

    await dialog.getByTestId('modal-save').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('open-data-mapper').first()).toBeVisible();

    // Persist the flow draft and verify saved mappings include both exact paths
    await page.getByTestId('save-button').click();
    await expect
      .poll(() =>
        page.evaluate(
          ({ fid, did }) => {
            const st = (window as unknown as { __mockState: { flows: Map<string, MockFlowState> } }).__mockState;
            const cfg = st.flows.get(fid)?.draftData.nodes.find((n) => n.id === did)?.data['config'] as
              | { mappings?: Array<{ sourcePath: string; targetPath: string }> }
              | undefined;
            return (cfg?.mappings ?? []).map((m) => ({ sourcePath: m.sourcePath, targetPath: m.targetPath }));
          },
          { fid: flowId, did: DM_ID },
        ),
      )
      .toEqual([
        { sourcePath: '$.customer.name', targetPath: '$.customerName' },
        { sourcePath: '$.customer.address.city', targetPath: '$.city' },
      ]);

    // Reopen and confirm both mappings still produce expected output
    await page.getByTestId('open-data-mapper').first().click();
    const reopened = page.getByRole('dialog');
    await reopened.getByTestId('toolbar-preview-toggle').click();
    const reopenedPreview = reopened.locator('pre').last();
    await expect(reopenedPreview).toContainText('"customerName": "Ada"');
    await expect(reopenedPreview).toContainText('"city": "London"');
  });

  test('a move with the arrow keys can be undone, and a drag is one step', async ({ page }) => {
    const flowId = 'flow-move-1';
    await installMockBackend(page, {
      flows: [
        {
          flowId,
          name: 'Moved Flow',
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
    await page.getByTestId(`flow-row-${flowId}`).click();

    const step = page.locator(`.react-flow__node[data-id="${WH_ID}"]`);
    await expect(step).toBeVisible({ timeout: 15_000 });
    const place = () => step.evaluate((el) => (el as HTMLElement).style.transform);
    const undo = page.getByTestId('canvas-undo-button');
    await expect(undo).toBeDisabled();
    const start = await place();

    await step.focus();
    await page.keyboard.press('Enter'); // selects it
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect.poll(place).not.toBe(start);
    await undo.click();
    await expect.poll(place).toBe(start);
    await expect(undo).toBeDisabled();

    const box = (await step.boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + 14);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + 74, { steps: 8 });
    await page.mouse.up();
    await expect.poll(place).not.toBe(start);
    await undo.click();
    await expect.poll(place).toBe(start);
    await expect(undo).toBeDisabled();
  });
});
