import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { flowQueryKey } from './useFlow';
import { flowComponentDriftQueryKey } from './useFlowComponentDrift';
import { orgFlowDriftSummaryQueryKey } from './useOrgFlowDriftSummary';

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
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
      // Refresh the canvas "Updates N" drift badge — drift is computed against
      // the published version, so publishing an upgrade should clear it live.
      void qc.invalidateQueries({ queryKey: flowComponentDriftQueryKey(orgId, flowId) });
      // Refresh the Flows-list drift summary — publishing can change this
      // flow's published drift count/severity.
      void qc.invalidateQueries({ queryKey: orgFlowDriftSummaryQueryKey(orgId) });
    },
  });
}
