import { useQuery } from '@tanstack/react-query';
import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { DashboardThroughputDTO } from '@kineticflux/shared-dto/dist/dashboard/dashboardThroughput.dto';
import { client } from '@/api/client';

export const dashboardThroughputKey = (orgId: string, range: TimeRangeENUM) =>
  ['dashboard', orgId, 'throughput', range] as const;

export function useDashboardThroughput(orgId: string, range: TimeRangeENUM) {
  return useQuery({
    queryKey: dashboardThroughputKey(orgId, range),
    queryFn: async (): Promise<DashboardThroughputDTO> => {
      const res = await client.get<DashboardThroughputDTO>(`/organizations/${orgId}/dashboard/throughput`, {
        params: { range },
      });
      return res.data;
    },
    enabled: Boolean(orgId),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });
}
