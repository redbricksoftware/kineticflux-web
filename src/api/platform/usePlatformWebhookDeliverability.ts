import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { WebhookDeliverabilitySnapshotDTO } from './platformWebhookDeliverability.types';

export const platformWebhookDeliverabilityQueryKey = ['platform', 'webhook-deliverability'] as const;

export function usePlatformWebhookDeliverability() {
  return useQuery<WebhookDeliverabilitySnapshotDTO>({
    queryKey: platformWebhookDeliverabilityQueryKey,
    queryFn: async () => {
      const { data } = await client.get<WebhookDeliverabilitySnapshotDTO>(
        '/platform/webhook-deliverability',
      );
      return data;
    },
    refetchInterval: 30_000,
    staleTime: 5_000,
  });
}
