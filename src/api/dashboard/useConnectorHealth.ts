import { useQuery } from '@tanstack/react-query';
import type { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ConnectorHealthDTO } from '@kineticflux/shared-dto/dashboard/connectorHealth.dto';
import { client } from '@/api/client';

export const connectorHealthKey = (orgId: string, range: TimeRangeENUM) =>
  ['dashboard', orgId, 'connector-health', range] as const;

export function useConnectorHealth(orgId: string, range: TimeRangeENUM) {
  return useQuery({
    queryKey: connectorHealthKey(orgId, range),
    queryFn: async (): Promise<ConnectorHealthDTO> => {
      const res = await client.get<ConnectorHealthDTO>(`/organizations/${orgId}/dashboard/connector-health`, {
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
