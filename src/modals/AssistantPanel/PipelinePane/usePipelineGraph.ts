import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import { useFlow } from '@/api/flows/useFlow';
import { resolveFlowGraph, type FlowVersionSource } from '@/pages/FlowsCanvasPage/useCanvasVersionSeed';
import { useAssistantStore } from '@/stores/assistantStore';

/**
 * The graph that the pipeline pane shows: the assistant's steps while it works, because
 * svc saves them only at the end of the turn, and otherwise the saved flow, which is what
 * a test runs. After a turn, the steps are shown until the flow has been loaded again.
 */
export function usePipelineGraph(orgId: string, flowId: string): FlowGraph | null {
  const { data: flow, dataUpdatedAt } = useFlow(orgId, flowId);
  const snapshot = useAssistantStore((s) => s.latestFlowSnapshot);
  const snapshotAt = useAssistantStore((s) => s.latestFlowSnapshotAt);
  const working = useAssistantStore((s) => s.streaming !== null);
  const saved = flow ? resolveFlowGraph(flow as FlowVersionSource) : null;
  return snapshot && (working || !saved || dataUpdatedAt <= snapshotAt) ? snapshot : saved;
}
