import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AtlasPageDTO } from './index';
import type { NodeTypeENUM } from '@kineticflux/shared-dto/enums/nodeType.enum';
import { getAtlas } from './index';

export const dependencyAtlasQueryKey = (orgId: string, params: { nodeType?: NodeTypeENUM[]; cursor?: string; limit?: number }) =>
  // limit is included so different page sizes produce distinct cache entries (web-04-F1).
  ['dependency-graph', 'atlas', orgId, params.nodeType ?? null, params.cursor ?? null, params.limit ?? 100] as const;

export function useDependencyAtlas(
  orgId: string,
  params: { nodeType?: NodeTypeENUM[]; cursor?: string; limit?: number } = {},
): UseQueryResult<AtlasPageDTO, Error> {
  return useQuery({
    queryKey: dependencyAtlasQueryKey(orgId, params),
    queryFn: () => getAtlas(orgId, params),
    enabled: Boolean(orgId),
  });
}
