import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { QueueHealthSnapshotDTO } from './platformQueueHealth.types';

export const platformQueueHealthQueryKey = ['platform', 'queue-health'] as const;

export function usePlatformQueueHealth() {
  return useQuery<QueueHealthSnapshotDTO>({
    queryKey: platformQueueHealthQueryKey,
    queryFn: async () => {
      const { data } = await client.get<QueueHealthSnapshotDTO>('/platform/queue-health');
      return data;
    },
    refetchInterval: 30_000,
    staleTime: 5_000,
  });
}
