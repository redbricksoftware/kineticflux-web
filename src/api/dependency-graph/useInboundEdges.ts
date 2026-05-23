import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { EdgesWithNamesDTO } from './index';
import type { NodeTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums/nodeType.enum';
import { getInbound } from './index';

export const inboundEdgesQueryKey = (orgId: string, targetType: NodeTypeENUM | undefined, targetId: string | undefined) =>
  ['dependency-graph', 'inbound', orgId, targetType, targetId] as const;

export function useInboundEdges(
  orgId: string,
  targetType: NodeTypeENUM | undefined,
  targetId: string | undefined,
): UseQueryResult<EdgesWithNamesDTO, Error> {
  return useQuery({
    queryKey: inboundEdgesQueryKey(orgId, targetType, targetId),
    queryFn: () => getInbound(orgId, targetType!, targetId!),
    enabled: Boolean(orgId && targetType && targetId),
  });
}
