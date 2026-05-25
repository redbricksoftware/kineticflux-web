import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { PlatformCostUsageSnapshotDTO } from './platformCostUsage.types';

export const platformCostUsageQueryKey = ['platform', 'cost-usage'] as const;

export function usePlatformCostUsage() {
  return useQuery<PlatformCostUsageSnapshotDTO>({
    queryKey: platformCostUsageQueryKey,
    queryFn: async () => {
      const { data } = await client.get<PlatformCostUsageSnapshotDTO>('/platform/cost-usage');
      return data;
    },
    refetchInterval: 30_000,
    staleTime: 5_000,
  });
}
