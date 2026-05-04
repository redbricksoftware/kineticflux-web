import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { RunStatus } from '@/pages/FlowsCanvasPage/runs/runStatus';

export interface RunErrorResponse {
  error: { type: string; message: string; stack?: string; details?: { vertexId?: string; componentType?: string } } | null;
}

interface Params {
  orgId: string;
  flowRunId: string | null;
  /**
   * Re-fetch keying. Pass the current run status from the SSE context — the
   * cache invalidates when the run terminates so the error JSON is up-to-date.
   */
  runStatus: RunStatus;
  enabled: boolean;
}

export function useRunError(params: Params): UseQueryResult<RunErrorResponse, Error> {
  const { orgId, flowRunId, runStatus, enabled } = params;
  return useQuery({
    queryKey: ['runs', orgId, flowRunId, 'error', runStatus],
    queryFn: async () => {
      const res = await client.get<RunErrorResponse>(
        `/organizations/${orgId}/runs/${flowRunId}/error`,
      );
      return res.data;
    },
    enabled: enabled && Boolean(orgId && flowRunId),
    staleTime: 0,
  });
}
