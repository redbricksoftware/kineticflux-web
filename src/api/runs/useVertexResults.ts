import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/dist/runs/flowRunVertexResult.dto';
import { client } from '@/api/client';

export const vertexResultsQueryKey = (orgId: string, flowRunId: string) =>
  ['runs', orgId, flowRunId, 'vertex-results'] as const;

/**
 * Fetches the terminal per-vertex results for a completed run.
 * Returns an empty array when the run pre-dates the persistence consumer
 * (older runs have no rows). Callers should check `data.length === 0` + run
 * terminal status to show the "older run" truncation banner.
 *
 * No refetch interval — vertex results are terminal data.
 */
export function useVertexResults(
  orgId: string,
  flowRunId: string,
): UseQueryResult<FlowRunVertexResultDTO[], Error> {
  return useQuery({
    queryKey: vertexResultsQueryKey(orgId, flowRunId),
    queryFn: async (): Promise<FlowRunVertexResultDTO[]> => {
      const res = await client.get<FlowRunVertexResultDTO[]>(
        `/organizations/${orgId}/runs/${flowRunId}/vertex-results`,
      );
      return res.data;
    },
    enabled: Boolean(orgId && flowRunId),
    staleTime: Infinity,
  });
}
