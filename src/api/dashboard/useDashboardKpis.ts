import { useQuery } from '@tanstack/react-query';
import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { DashboardKpisDTO } from '@kineticflux/shared-dto/dist/dashboard/dashboardKpis.dto';
import { client } from '@/api/client';

export const dashboardKpisKey = (orgId: string, range: TimeRangeENUM) =>
  ['dashboard', orgId, 'kpis', range] as const;

/**
 * KPI strip — refresh on focus + every 30s while focused (spec §5 cadence
 * summary). 15s staleTime aligns with svc Cache-Control max-age=15.
 */
export function useDashboardKpis(orgId: string, range: TimeRangeENUM) {
  return useQuery({
    queryKey: dashboardKpisKey(orgId, range),
    queryFn: async (): Promise<DashboardKpisDTO> => {
      const res = await client.get<DashboardKpisDTO>(`/organizations/${orgId}/dashboard/kpis`, {
        params: { range },
      });
      return res.data;
    },
    enabled: Boolean(orgId),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });
}
