import { useInfiniteQuery } from '@tanstack/react-query';
import { getAtlas } from './index';

export const dependencyAtlasQueryKey = (orgId: string) => ['dependency-graph', 'atlas', orgId] as const;

/** The graph by pages of flows, each with all that they use: a connection can be on several pages. */
export function useDependencyAtlas(orgId: string) {
  return useInfiniteQuery({
    queryKey: dependencyAtlasQueryKey(orgId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => getAtlas(orgId, { cursor: pageParam ?? undefined }),
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(orgId),
  });
}
