import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { FlowRun } from '@kineticflux/shared-dto/dist/runs/flowRun.entity';
import { client } from '@/api/client';

export const runQueryKey = (orgId: string, flowRunId: string) =>
  ['runs', orgId, flowRunId] as const;

/**
 * Fetches a single FlowRun by ID. Terminal data — no refetch interval.
 */
export function useRun(
  orgId: string,
  flowRunId: string,
): UseQueryResult<FlowRun, Error> {
  return useQuery({
    queryKey: runQueryKey(orgId, flowRunId),
    queryFn: async (): Promise<FlowRun> => {
      const res = await client.get<FlowRun>(
        `/organizations/${orgId}/runs/${flowRunId}`,
      );
      return res.data;
    },
    enabled: Boolean(orgId && flowRunId),
    staleTime: 30_000,
  });
}
