import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { ConnectorVendorHealthSnapshotDTO } from './platformConnectorVendorHealth.types';

export const platformConnectorVendorHealthQueryKey = ['platform', 'connector-vendor-health'] as const;

export function usePlatformConnectorVendorHealth() {
  return useQuery<ConnectorVendorHealthSnapshotDTO>({
    queryKey: platformConnectorVendorHealthQueryKey,
    queryFn: async () => {
      const { data } = await client.get<ConnectorVendorHealthSnapshotDTO>(
        '/platform/connector-vendor-health',
      );
      return data;
    },
    refetchInterval: 30_000,
    staleTime: 5_000,
  });
}
