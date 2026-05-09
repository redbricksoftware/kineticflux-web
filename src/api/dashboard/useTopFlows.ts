import { useQuery } from '@tanstack/react-query';
import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { TopFlowsRowDTO } from '@kineticflux/shared-dto/dist/dashboard/topFlowsRow.dto';
import { client } from '@/api/client';

export const topFlowsKey = (orgId: string, range: TimeRangeENUM, limit: number) =>
  ['dashboard', orgId, 'top-flows', range, limit] as const;

/**
 * Top flows by volume — slow-moving aggregate, refresh every 5min + focus.
 */
export function useTopFlows(orgId: string, range: TimeRangeENUM, limit = 10) {
  return useQuery({
    queryKey: topFlowsKey(orgId, range, limit),
    queryFn: async (): Promise<TopFlowsRowDTO[]> => {
      const res = await client.get<TopFlowsRowDTO[]>(`/organizations/${orgId}/dashboard/top-flows`, {
        params: { range, limit },
      });
      return res.data;
    },
    enabled: Boolean(orgId),
    refetchInterval: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });
}
