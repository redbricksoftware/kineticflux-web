import { useQuery, keepPreviousData, type QueryFilters } from '@tanstack/react-query';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { client } from '@/api/client';
import { runsRefetchInterval } from './runStatus';

export const runsQueryKey = (orgId: string, limit?: number) =>
  ['runs', orgId, limit] as const;

export interface UseListRunsOptions {
  /** Minimum age of cached data (ms) before a background refetch is triggered. */
  staleTime?: number;
}

/** Every list of runs of the organization, but not the runs themselves: their steps are kept for good. */
export const runListsFilter = (orgId: string): QueryFilters => ({
  predicate: ({ queryKey: [scope, org, list] }) => scope === 'runs' && org === orgId && (list === 'flow' || typeof list !== 'string'),
});

export function useListRuns(orgId: string, limit = 50, options?: UseListRunsOptions) {
  return useQuery({
    queryKey: runsQueryKey(orgId, limit),
    queryFn: async (): Promise<FlowRun[]> => {
      const res = await client.get<FlowRun[]>(`/organizations/${orgId}/runs`, {
        params: { limit },
      });
      return res.data;
    },
    enabled: Boolean(orgId),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => runsRefetchInterval(query.state.data),
    staleTime: options?.staleTime,
    refetchOnWindowFocus: true,
  });
}
