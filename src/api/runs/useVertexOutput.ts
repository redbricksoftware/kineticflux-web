import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { VertexStatus } from '@/pages/FlowsCanvasPage/runs/runStatus';

export interface VertexOutputResponse {
  output: unknown | null;
}

interface Params {
  orgId: string;
  flowRunId: string | null;
  vertexId: string | null;
  /**
   * Re-fetch keying. Pass the current vertex status from the SSE context — the
   * cache invalidates when status flips so a re-run produces fresh output.
   */
  status: VertexStatus | undefined;
  /**
   * Whether the hook should fetch. The caller decides based on its threshold
   * policy (e.g., outputSummary.size <= 8192).
   */
  enabled: boolean;
}

export function useVertexOutput(params: Params): UseQueryResult<VertexOutputResponse, Error> {
  const { orgId, flowRunId, vertexId, status, enabled } = params;
  return useQuery({
    queryKey: ['runs', orgId, flowRunId, 'vertices', vertexId, 'output', status],
    queryFn: async () => {
      const res = await client.get<VertexOutputResponse>(
        `/organizations/${orgId}/runs/${flowRunId}/vertices/${vertexId}/output`,
      );
      return res.data;
    },
    enabled: enabled && Boolean(orgId && flowRunId && vertexId),
    staleTime: 0,
  });
}
