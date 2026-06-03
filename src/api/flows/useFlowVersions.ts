import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FlowVersionDetailDTO, FlowVersionRowDTO } from '@kineticflux/shared-dto/runs/flowVersion.entity';
import { client } from '@/api/client';
import { flowQueryKey } from './useFlow';
import { flowsQueryKey } from './useListFlows';

export interface FlowVersionsPage {
  items: FlowVersionRowDTO[];
  hasMore: boolean;
}

export function useFlowVersions(orgId: string, flowId: string) {
  return useInfiniteQuery<FlowVersionsPage>({
    queryKey: ['flowVersions', orgId, flowId],
    initialPageParam: undefined,
    queryFn: async ({ pageParam }) => {
      const params: Record<string, string> = { limit: '50' };
      if (pageParam) params['before'] = pageParam as string;
      const res = await client.get<FlowVersionsPage>(
        `/organizations/${orgId}/flows/${flowId}/versions`,
        { params },
      );
      return res.data;
    },
    getNextPageParam: (lastPage) => {
      if (!lastPage.hasMore) return undefined;
      const lastItem = lastPage.items.at(-1);
      return lastItem?.flowVersionId;
    },
    enabled: Boolean(orgId && flowId),
  });
}

export function useFlowVersion(orgId: string, flowId: string, versionId: string | null) {
  return useQuery<FlowVersionDetailDTO>({
    queryKey: ['flowVersion', orgId, flowId, versionId],
    queryFn: async () => {
      const res = await client.get<FlowVersionDetailDTO>(
        `/organizations/${orgId}/flows/${flowId}/versions/${versionId}`,
      );
      return res.data;
    },
    enabled: Boolean(orgId && flowId && versionId),
  });
}

type RevertPayload = {
  flowId: string;
  publishedVersionId: string;
  publishedVersionNumber: number;
  publishedAt: string;
};

export function useRevertFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  const mutation = useMutation<RevertPayload, Error, string>({
    mutationFn: async (versionId: string) => {
      const res = await client.post<RevertPayload>(
        `/organizations/${orgId}/flows/${flowId}/revert/${versionId}`,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
      void qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: ['flowVersions', orgId, flowId] });
    },
  });

  return {
    ...mutation,
    // Preserve the original call shape used by VersionHistoryPanel:
    //   const { revert } = useRevertFlow(orgId, flowId);
    //   await revert(versionId);
    revert: mutation.mutateAsync,
  };
}
