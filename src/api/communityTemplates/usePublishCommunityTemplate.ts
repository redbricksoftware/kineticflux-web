import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type { PublishCommunityTemplateDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import type { TemplateRowDTO } from '@kineticflux/shared-dto/templates/template.entity';
import { COMMUNITY_TEMPLATES_QUERY_KEY } from './useCommunityTemplates';

/**
 * Publish a flow as a NEW community template. svc blanks the source graph,
 * inserts a SCANNING row, and kicks off the automated scan pipeline.
 */
export function usePublishCommunityTemplate() {
  const qc = useQueryClient();
  return useMutation<TemplateRowDTO, AxiosError<unknown>, { orgId: string; body: PublishCommunityTemplateDTO }>({
    onError: shownByCaller,
    mutationFn: async ({ orgId, body }) => {
      const res = await client.post<TemplateRowDTO>(
        `/organizations/${encodeURIComponent(orgId)}/templates/community`,
        body,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: COMMUNITY_TEMPLATES_QUERY_KEY });
    },
  });
}
