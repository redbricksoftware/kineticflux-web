import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { PlatformHealthSnapshotDTO } from './platformHealth.types';

export const platformHealthQueryKey = ['platform', 'health'] as const;

export function usePlatformHealth() {
  return useQuery<PlatformHealthSnapshotDTO>({
    queryKey: platformHealthQueryKey,
    queryFn: async () => {
      const { data } = await client.get<PlatformHealthSnapshotDTO>('/platform/health');
      return data;
    },
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
}
