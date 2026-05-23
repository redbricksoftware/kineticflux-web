import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { DependentFlowDTO } from './index';
import { getConnectorInstanceDependents, getSecretRefDependents } from './index';

export const connectorInstanceDependentsQueryKey = (orgId: string, id: string) =>
  ['dependency-graph', 'dependents', 'connector-instance', orgId, id] as const;

export function useConnectorInstanceDependents(
  orgId: string,
  id: string,
): UseQueryResult<DependentFlowDTO[], Error> {
  return useQuery({
    queryKey: connectorInstanceDependentsQueryKey(orgId, id),
    queryFn: () => getConnectorInstanceDependents(orgId, id),
    enabled: Boolean(orgId && id),
  });
}

export const secretRefDependentsQueryKey = (orgId: string, id: string) =>
  ['dependency-graph', 'dependents', 'secret-ref', orgId, id] as const;

export function useSecretRefDependents(
  orgId: string,
  id: string,
): UseQueryResult<DependentFlowDTO[], Error> {
  return useQuery({
    queryKey: secretRefDependentsQueryKey(orgId, id),
    queryFn: () => getSecretRefDependents(orgId, id),
    enabled: Boolean(orgId && id),
  });
}
