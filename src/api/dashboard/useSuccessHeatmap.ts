import { useQuery } from '@tanstack/react-query';
import type { SuccessHeatmapDTO } from '@kineticflux/shared-dto/dist/dashboard/successHeatmap.dto';
import { client } from '@/api/client';

export const successHeatmapKey = (orgId: string) => ['dashboard', orgId, 'heatmap'] as const;

/**
 * Execution-success heatmap — fixed last-24h window, refetched on focus only.
 * No interval per spec §5 refresh-cadence summary.
 */
export function useSuccessHeatmap(orgId: string) {
  return useQuery({
    queryKey: successHeatmapKey(orgId),
    queryFn: async (): Promise<SuccessHeatmapDTO> => {
      const res = await client.get<SuccessHeatmapDTO>(`/organizations/${orgId}/dashboard/heatmap`);
      return res.data;
    },
    enabled: Boolean(orgId),
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });
}
