import { useInfiniteQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CommunityTemplateListResponseDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';

export const COMMUNITY_TEMPLATES_QUERY_KEY = ['community-templates'] as const;
export const PAGE_SIZE = 30;

/**
 * Cross-org community-template catalog — paginated over the {items,nextCursor}
 * cursor envelope svc returns from GET /organizations/:orgId/templates/community.
 */
export function useCommunityTemplates(orgId: string | null) {
  return useInfiniteQuery({
    queryKey: [...COMMUNITY_TEMPLATES_QUERY_KEY, 'list', orgId ?? 'none'],
    enabled: !!orgId,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<CommunityTemplateListResponseDTO> => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (pageParam) params.set('cursor', pageParam);
      const res = await client.get<CommunityTemplateListResponseDTO>(
        `/organizations/${orgId}/templates/community?${params.toString()}`,
      );
      return res.data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
