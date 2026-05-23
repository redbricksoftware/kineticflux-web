import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { EdgesWithNamesDTO } from './index';
import type { NodeTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums/nodeType.enum';
import { getOutbound } from './index';

export const outboundEdgesQueryKey = (orgId: string, sourceType: NodeTypeENUM | undefined, sourceId: string | undefined) =>
  ['dependency-graph', 'outbound', orgId, sourceType, sourceId] as const;

export function useOutboundEdges(
  orgId: string,
  sourceType: NodeTypeENUM | undefined,
  sourceId: string | undefined,
): UseQueryResult<EdgesWithNamesDTO, Error> {
  return useQuery({
    queryKey: outboundEdgesQueryKey(orgId, sourceType, sourceId),
    queryFn: () => getOutbound(orgId, sourceType!, sourceId!),
    enabled: Boolean(orgId && sourceType && sourceId),
  });
}
