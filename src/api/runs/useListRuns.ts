import { useQuery, keepPreviousData, type QueryFilters } from '@tanstack/react-query';
import type { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { client } from '@/api/client';
import { runsRefetchInterval } from './runStatus';

/** A run of the list. `wasRerun` is there for failed and timed-out runs; an older svc does not send it. */
export type ListedRun = FlowRun & { wasRerun?: boolean };

export const runsQueryKey = (orgId: string, limit?: number, filter?: RunsFilter) =>
  [...['runs', orgId, limit] as const, ...(filter?.flowId || filter?.status ? [filter] : [])] as const;

/** What svc can filter by, before it cuts the list off at the limit. */
export interface RunsFilter {
  flowId?: string;
  status?: RunStatusENUM;
}

export interface UseListRunsOptions extends RunsFilter {
  /** Minimum age of cached data (ms) before a background refetch is triggered. */
  staleTime?: number;
}

/** Every list of runs of the organization, but not the runs themselves: their steps are kept for good. */
export const runListsFilter = (orgId: string): QueryFilters => ({
  predicate: ({ queryKey: [scope, org, list] }) => scope === 'runs' && org === orgId && (list === 'flow' || typeof list !== 'string'),
});

export function useListRuns(orgId: string, limit = 50, options?: UseListRunsOptions) {
  const filter: RunsFilter = { flowId: options?.flowId, status: options?.status };
  return useQuery({
    queryKey: runsQueryKey(orgId, limit, filter),
    queryFn: async (): Promise<ListedRun[]> => {
      const res = await client.get<ListedRun[]>(`/organizations/${orgId}/runs`, {
        params: { limit, ...filter },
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
