/**
 * Shared graph-query helpers used by in-panel action buttons
 * (RotateApiKeyButton, RotatePollingKeyButton, and future buttons).
 */
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type { FlowVersionDetailDTO } from '@kineticflux/shared-dto/runs/flowVersion.entity';

type FlowWithVersions = {
  draftVersion?: FlowVersionDetailDTO | null;
  publishedVersion?: FlowVersionDetailDTO | null;
};

/**
 * Returns true when `vertexId` exists in the persisted graph (draft or
 * published version).  Used to gate actions that require a Trigger row in the
 * DB (created by TriggerSyncService.rebuildForFlow inside FlowService.update).
 */
export function isVertexInSavedGraph(flow: unknown, vertexId: string): boolean {
  if (!flow) return false;
  const f = flow as FlowWithVersions;
  const graph = (f.draftVersion?.data ?? f.publishedVersion?.data) as FlowGraph | undefined;
  if (!graph) return false;
  return (graph.nodes ?? []).some((n) => n.id === vertexId);
}
