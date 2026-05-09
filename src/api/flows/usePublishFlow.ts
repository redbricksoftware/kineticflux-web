import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { flowQueryKey } from './useFlow';

export interface PublishFlowResult {
  flowId: string;
  publishedVersionId: string;
  publishedVersionNumber: number;
  publishedAt: string;
}

export function usePublishFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await client.post<PublishFlowResult>(
        `/organizations/${orgId}/flows/${flowId}/publish`,
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) }),
  });
}
