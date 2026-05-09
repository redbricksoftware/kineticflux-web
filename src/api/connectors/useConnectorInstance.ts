import { useQuery } from '@tanstack/react-query';
import { getConnectorInstance } from './index';

export const connectorInstanceQueryKey = (orgId: string, connectorInstanceId: string) =>
  ['connectors', 'instances', orgId, connectorInstanceId] as const;

export function useConnectorInstance(orgId: string, connectorInstanceId: string) {
  return useQuery({
    queryKey: connectorInstanceQueryKey(orgId, connectorInstanceId),
    queryFn: () => getConnectorInstance(orgId, connectorInstanceId),
    enabled: Boolean(orgId) && Boolean(connectorInstanceId),
  });
}
