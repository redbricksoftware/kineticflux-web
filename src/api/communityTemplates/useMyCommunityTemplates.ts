import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { MyCommunityTemplateRowDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import { COMMUNITY_TEMPLATES_QUERY_KEY } from './useCommunityTemplates';

/**
 * The caller's own published community templates — every review status,
 * including reviewNote/pendingReviewStatus. Never carries scanVerdict
 * (admin-only; see AdminCommunityTemplateRowDTO).
 */
export function useMyCommunityTemplates(orgId: string | null) {
  return useQuery({
    queryKey: [...COMMUNITY_TEMPLATES_QUERY_KEY, 'mine', orgId ?? 'none'],
    enabled: !!orgId,
    queryFn: async (): Promise<MyCommunityTemplateRowDTO[]> => {
      if (!orgId) throw new Error('useMyCommunityTemplates: orgId is required');
      const res = await client.get<MyCommunityTemplateRowDTO[]>(
        `/organizations/${encodeURIComponent(orgId)}/templates/community/mine`,
      );
      return res.data;
    },
  });
}
