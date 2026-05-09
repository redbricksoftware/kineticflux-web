import { useQuery } from '@tanstack/react-query';
import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ConnectorStatusRowDTO } from '@kineticflux/shared-dto/dist/dashboard/connectorStatusRow.dto';
import { client } from '@/api/client';

export const connectorStatusKey = (orgId: string, range: TimeRangeENUM) =>
  ['dashboard', orgId, 'connector-status', range] as const;

export function useConnectorStatus(orgId: string, range: TimeRangeENUM) {
  return useQuery({
    queryKey: connectorStatusKey(orgId, range),
    queryFn: async (): Promise<ConnectorStatusRowDTO[]> => {
      const res = await client.get<ConnectorStatusRowDTO[]>(`/organizations/${orgId}/dashboard/connector-status`, {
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
