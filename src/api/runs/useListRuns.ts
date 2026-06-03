import { useQuery, keepPreviousData } from '@tanstack/react-query';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { client } from '@/api/client';
import { runsRefetchInterval } from './runStatus';

export const runsQueryKey = (orgId: string, limit?: number) =>
  ['runs', orgId, limit] as const;

export function useListRuns(orgId: string, limit = 50) {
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
  });
}
