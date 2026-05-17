import { useQuery } from '@tanstack/react-query';
import type { ConnectorInstanceUsageDTO } from './index';
import { listConnectorInstanceUsage } from './index';

export const connectorUsageQueryKey = (orgId: string) =>
  ['connectors', 'usage', orgId] as const;

export function useConnectorUsage(orgId: string) {
  return useQuery<ConnectorInstanceUsageDTO[]>({
    queryKey: connectorUsageQueryKey(orgId),
    queryFn: () => listConnectorInstanceUsage(orgId),
    enabled: Boolean(orgId),
  });
}
