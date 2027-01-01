import { http, HttpResponse } from 'msw';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { RunStatusENUM, RunTriggerENUM, FlowRunKindENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import {
  mockFlows,
  mockFlowVersions,
  mockFlowRuns,
  genFlowMockId,
  findFlowVersion,
  EMPTY_FLOW_GRAPH,
  type MockFlow,
} from '../fixtures/flows';
import { authError, callerHasPermissionForOrg, requireBearer } from './_auth';

/**
 * Minimal flows + runs MSW surface backing the mocked "flow lifecycle" e2e
 * journey (WEB-QUAL-034 / e2e/flow-run.spec.ts): create → list → open canvas
 * → trigger a run → run reaches a terminal status. NOT a full svc emulation —
 * no publish/lock/version-history/drift semantics beyond the empty/no-op
 * shape needed for FlowsListPage + the canvas's initial mount to render
 * without error.
 */

function toFlowRow(f: MockFlow) {
  return {
    flowId: f.flowId,
    organizationId: f.organizationId,
    name: f.name,
    description: f.description,
    icon: f.icon,
    gradient: f.gradient,
    isActive: f.isActive,
    basedOnTemplateId: f.basedOnTemplateId,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
    componentIds: [] as string[],
    flowFailureContact: f.flowFailureContact,
  };
}

function toFlowDetail(f: MockFlow) {
  return {
    ...f,
    draftVersion: findFlowVersion(f.draftVersionId),
    publishedVersion: findFlowVersion(f.publishedVersionId),
  };
}

export const flowsHandlers = [
  http.get('/organizations/:orgId/flows', ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    if (!callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.FLOW_READ)) {
      return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const items = mockFlows.filter((f) => f.organizationId === orgId).map(toFlowRow);
    return HttpResponse.json({ items, nextCursor: null });
  }),

  // useOrgFlowDriftSummary — always empty (no drift semantics in the mocked
  // suite). Without this handler the query sits in an unmocked-warn/retry
  // loop; FlowsListPage doesn't gate render on it, but mocking it keeps the
  // e2e run quiet and fast.
  http.get('/organizations/:orgId/flow-drift-summary', ({ request }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    return HttpResponse.json({ items: [] });
  }),

  http.post('/organizations/:orgId/flows', async ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    if (!callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.FLOW_EDIT)) {
      return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const body = (await request.json()) as {
      name: string;
      description?: string;
      icon?: string;
      gradient?: string;
      data?: FlowGraph;
    };
    if (!body.name || typeof body.name !== 'string') {
      return HttpResponse.json({ message: 'name is required' }, { status: 400 });
    }
    const now = new Date().toISOString();
    const flowId = genFlowMockId('flow');
    const flowVersionId = genFlowMockId('fv');
    mockFlowVersions.push({
      flowVersionId,
      flowId,
      data: body.data ?? EMPTY_FLOW_GRAPH,
      createdAt: now,
    });
    const flow: MockFlow = {
      flowId,
      organizationId: orgId,
      name: body.name,
      description: body.description ?? null,
      icon: body.icon ?? null,
      gradient: body.gradient ?? null,
      isActive: true,
      basedOnTemplateId: null,
      publishedVersionId: null,
      draftVersionId: flowVersionId,
      flowFailureContact: null,
      createdAt: now,
      updatedAt: now,
      proServiceQuoteActive: false,
      isEphemeralTestRun: false,
    };
    mockFlows.push(flow);
    return HttpResponse.json(toFlowDetail(flow), { status: 201 });
  }),

  http.get('/organizations/:orgId/flows/:flowId', ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    if (!callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.FLOW_READ)) {
      return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const flow = mockFlows.find((f) => f.flowId === params.flowId && f.organizationId === orgId);
    if (!flow) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    return HttpResponse.json(toFlowDetail(flow));
  }),

  http.patch('/organizations/:orgId/flows/:flowId', async ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    if (!callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.FLOW_EDIT)) {
      return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const flow = mockFlows.find((f) => f.flowId === params.flowId && f.organizationId === orgId);
    if (!flow) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const body = (await request.json()) as {
      name?: string;
      description?: string | null;
      icon?: string;
      gradient?: string;
      data?: FlowGraph;
      isActive?: boolean;
    };
    if (typeof body.name === 'string') flow.name = body.name;
    if (body.description !== undefined) flow.description = body.description;
    if (typeof body.icon === 'string') flow.icon = body.icon;
    if (typeof body.gradient === 'string') flow.gradient = body.gradient;
    if (typeof body.isActive === 'boolean') flow.isActive = body.isActive;
    if (body.data) {
      const version = findFlowVersion(flow.draftVersionId);
      if (version) version.data = body.data;
    }
    flow.updatedAt = new Date().toISOString();
    return HttpResponse.json(toFlowDetail(flow));
  }),

  http.delete('/organizations/:orgId/flows/:flowId', ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    if (!callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.FLOW_DELETE)) {
      return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const idx = mockFlows.findIndex((f) => f.flowId === params.flowId && f.organizationId === orgId);
    if (idx === -1) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const [removed] = mockFlows.splice(idx, 1);
    if (removed) {
      const versionIdx = mockFlowVersions.findIndex((v) => v.flowId === removed.flowId);
      if (versionIdx !== -1) mockFlowVersions.splice(versionIdx, 1);
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.post('/organizations/:orgId/flows/:flowId/publish', ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    if (!callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.FLOW_PUBLISH)) {
      return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const flow = mockFlows.find((f) => f.flowId === params.flowId && f.organizationId === orgId);
    if (!flow) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    flow.publishedVersionId = flow.draftVersionId;
    flow.updatedAt = new Date().toISOString();
    return HttpResponse.json({ publishedVersionId: flow.publishedVersionId, warnings: [] });
  }),

  http.post('/organizations/:orgId/flows/:flowId/runs', async ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    if (!callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.FLOW_EXECUTE)) {
      return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const flow = mockFlows.find((f) => f.flowId === params.flowId && f.organizationId === orgId);
    if (!flow) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const body = (await request.json().catch(() => ({}))) as { mode?: 'prod' | 'test' };
    if (body.mode === 'prod' && !flow.publishedVersionId) {
      return HttpResponse.json({ message: 'Publish the flow first.' }, { status: 422 });
    }
    const now = new Date().toISOString();
    const flowRunId = genFlowMockId('run');
    // Mocked suite has no worker, so runs resolve to SUCCEEDED synchronously —
    // callers that need a non-terminal state should stub their own
    // server.use() override on top of this handler.
    mockFlowRuns.push({
      flowRunId,
      organizationId: orgId,
      flowId: flow.flowId,
      status: RunStatusENUM.SUCCEEDED,
      kind: FlowRunKindENUM.FULL,
      trigger: RunTriggerENUM.MANUAL_UI,
      enqueuedAt: now,
      startedAt: now,
      completedAt: now,
      parentFlowRunId: null,
      rootFlowRunId: null,
    });
    return HttpResponse.json({ flowRunId }, { status: 201 });
  }),

  http.get('/organizations/:orgId/runs/:flowRunId', ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    if (!callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.FLOW_READ)) {
      return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const run = mockFlowRuns.find((r) => r.flowRunId === params.flowRunId && r.organizationId === orgId);
    if (!run) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    return HttpResponse.json(run);
  }),

  // Empty catalogs so the canvas + palette mount cleanly without a live
  // component/connector registry behind them.
  http.get('/admin/components', ({ request }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    return HttpResponse.json([]);
  }),

  http.get('/organizations/:orgId/components', ({ request }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    return HttpResponse.json([]);
  }),

  http.get('/organizations/:orgId/connectors', ({ request }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    return HttpResponse.json([]);
  }),

  http.get('/connectors', ({ request }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    return HttpResponse.json([]);
  }),
];
