import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CommunityTemplateDetailDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import { COMMUNITY_TEMPLATES_QUERY_KEY } from './useCommunityTemplates';

/**
 * Single catalog detail row (LIVE community templates only — svc 404s any
 * other review status for every caller, incl. the publisher).
 */
export function useCommunityTemplateDetail(orgId: string | null, templateId: string | null) {
  return useQuery({
    queryKey: [...COMMUNITY_TEMPLATES_QUERY_KEY, 'detail', orgId ?? 'none', templateId ?? 'none'],
    enabled: !!orgId && !!templateId,
    queryFn: async (): Promise<CommunityTemplateDetailDTO> => {
      if (!orgId || !templateId) {
        throw new Error('useCommunityTemplateDetail: orgId and templateId are required');
      }
      const res = await client.get<CommunityTemplateDetailDTO>(
        `/organizations/${encodeURIComponent(orgId)}/templates/community/${encodeURIComponent(templateId)}`,
      );
      return res.data;
    },
  });
}
