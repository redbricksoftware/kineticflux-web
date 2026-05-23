import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AtlasPageDTO } from './index';
import type { NodeTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums/nodeType.enum';
import { getAtlas } from './index';

export const dependencyAtlasQueryKey = (orgId: string, params: { nodeType?: NodeTypeENUM[]; cursor?: string }) =>
  ['dependency-graph', 'atlas', orgId, params.nodeType ?? null, params.cursor ?? null] as const;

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
