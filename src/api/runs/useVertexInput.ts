import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { VertexStatus } from '@/pages/FlowsCanvasPage/runs/runStatus';

export interface VertexInputResponse {
  input: Record<string, unknown> | null;
}

interface Params {
  orgId: string;
  flowRunId: string | null;
  vertexId: string | null;
  /**
   * Re-fetch keying. Pass the current vertex status from the SSE context — the
   * cache invalidates when status flips so a re-run produces a fresh
   * reconstruction (upstream outputs change between runs).
   */
  status: VertexStatus | undefined;
  /**
   * Whether the hook should fetch. The caller controls this so we can defer
   * to user interaction (only fetch when the Input tab is selected).
   */
  enabled: boolean;
}

/**
 * Fetches the server-side reconstructed input the vertex received during this
 * run. The endpoint merges static node.data from FlowRun.flowSnapshot with
 * upstream vertex outputs from FlowRun.result.outputs, indexed by the edge's
 * sourceHandle and written under edge.targetHandle. See bug #6.
 */
export function useVertexInput(params: Params): UseQueryResult<VertexInputResponse, Error> {
  const { orgId, flowRunId, vertexId, status, enabled } = params;
  return useQuery({
    queryKey: ['runs', orgId, flowRunId, 'vertices', vertexId, 'input', status],
    queryFn: async () => {
      const res = await client.get<VertexInputResponse>(
        `/organizations/${orgId}/runs/${flowRunId}/vertices/${vertexId}/input`,
      );
      return res.data;
    },
    enabled: enabled && Boolean(orgId && flowRunId && vertexId),
    staleTime: 0,
  });
}
