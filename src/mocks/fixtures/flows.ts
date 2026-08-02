import type { RunStatusENUM, RunTriggerENUM, FlowRunKindENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';

/**
 * In-memory flow/run store for the mocked e2e suite (WEB-QUAL-034). Lives for
 * the lifetime of the MSW worker (registered once per `npm run e2e` run), so
 * specs that create fixtures MUST use a unique name (e.g. `Date.now()`) and
 * clean up via DELETE in an afterEach — mirrors the live suite's own pattern
 * in e2e/live/03-flow-canvas.spec.ts.
 *
 * Loosely typed on purpose: the real `Flow`/`FlowRun` entities carry TypeORM
 * relation fields (organization, lockedByUser, etc.) that no web consumer
 * reads off the JSON response. This mirrors the rest of src/mocks (e.g.
 * FlowLockResult in useFlowLock.ts) rather than the auth.ts LoginResponseDTO
 * style, which is reserved for the few DTOs already type-imported here.
 */

export interface MockFlowVersion {
  flowVersionId: string;
  flowId: string;
  data: FlowGraph;
  createdAt: string;
}

export interface MockFlow {
  flowId: string;
  organizationId: string;
  name: string;
  description: string | null;
  icon: string | null;
  gradient: string | null;
  isActive: boolean;
  basedOnTemplateId: string | null;
  publishedVersionId: string | null;
  draftVersionId: string | null;
  flowFailureContact: string | null;
  createdAt: string;
  updatedAt: string;
  proServiceQuoteActive: boolean;
  isEphemeralTestRun: boolean;
}

export interface MockFlowRun {
  flowRunId: string;
  organizationId: string;
  flowId: string;
  status: RunStatusENUM;
  kind: FlowRunKindENUM;
  trigger: RunTriggerENUM;
  enqueuedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  parentFlowRunId: string | null;
  rootFlowRunId: string | null;
}

export const EMPTY_FLOW_GRAPH: FlowGraph = {
  nodes: [],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
};

export const mockFlows: MockFlow[] = [];
export const mockFlowVersions: MockFlowVersion[] = [];
export const mockFlowRuns: MockFlowRun[] = [];

export function genFlowMockId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function findFlowVersion(flowVersionId: string | null): MockFlowVersion | null {
  if (!flowVersionId) return null;
  return mockFlowVersions.find((v) => v.flowVersionId === flowVersionId) ?? null;
}
