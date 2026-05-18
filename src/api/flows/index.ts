import type { Flow } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import type { LatestVertexOutputDTO } from '@kineticflux/shared-dto/dist/runs/latestVertexOutput.dto';
import { client } from '@/api/client';

export { useDeleteFlow } from './useDeleteFlow';
export { useFlowFilterOptions } from './useFlowFilterOptions';
export type { FlowFilterOption } from './useFlowFilterOptions';

export async function getFlow(orgId: string, flowId: string): Promise<Flow> {
  const res = await client.get<Flow>(`/organizations/${orgId}/flows/${flowId}`);
  return res.data;
}

/**
 * Pulls the most recent FlowRun output for a vertex in a flow. Used by the
 * Data Mapper modal when its `source` input is wired to an upstream vertex.
 *
 * Response is a null envelope when no run has yet produced output for the
 * vertex — callers render the no-run-yet state without distinguishing 404.
 */
export async function getLatestVertexOutput(
  orgId: string,
  flowId: string,
  vertexId: string,
): Promise<LatestVertexOutputDTO> {
  const res = await client.get<LatestVertexOutputDTO>(
    `/organizations/${orgId}/flows/${flowId}/vertices/${encodeURIComponent(vertexId)}/latest-output`,
  );
  return res.data;
}
