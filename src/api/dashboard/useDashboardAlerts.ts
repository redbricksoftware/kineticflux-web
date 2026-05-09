import { useQuery } from '@tanstack/react-query';
import type { DashboardAlertDTO } from '@kineticflux/shared-dto/dist/dashboard/dashboardAlert.dto';
import { client } from '@/api/client';

export const dashboardAlertsKey = (orgId: string) =>
  ['dashboard', orgId, 'alerts'] as const;

/**
 * Recent alerts widget — fixed last-1h window per spec §5.A widget 5
 * (range param is intentionally not in the cache key).
 * Cadence: focus + every 30s.
 */
export function useDashboardAlerts(orgId: string) {
  return useQuery({
    queryKey: dashboardAlertsKey(orgId),
    queryFn: async (): Promise<DashboardAlertDTO[]> => {
      const res = await client.get<DashboardAlertDTO[]>(`/organizations/${orgId}/dashboard/alerts`);
      return res.data;
    },
    enabled: Boolean(orgId),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });
}
