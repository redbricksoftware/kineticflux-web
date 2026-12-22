import { useQuery } from '@tanstack/react-query';
import { listConnectorInstances } from './index';

export const connectorInstancesQueryKey = (orgId: string) =>
  ['connectors', 'instances', orgId] as const;

export function useConnectorInstances(orgId: string) {
  return useQuery({
    queryKey: connectorInstancesQueryKey(orgId),
    queryFn: () => listConnectorInstances(orgId),
    enabled: Boolean(orgId),
    refetchOnWindowFocus: true,
  });
}
