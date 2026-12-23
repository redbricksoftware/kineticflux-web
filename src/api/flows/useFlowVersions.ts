import { queryOptions, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FlowVersionDetailDTO, FlowVersionRowDTO } from '@kineticflux/shared-dto/runs/flowVersion.entity';
import { client } from '@/api/client';
import { flowInterfaceQueryKey } from './useFlowInterface';
import { flowTriggersQueryKey } from '@/api/triggers';
import { takeSecrets } from '@/canvas/triggerSecretHandover';
import { useWebhookSecretCacheOptional } from '@/canvas/WebhookSecretCacheContext';
import type { FlowWithTriggerSecrets } from './types';
import { clearReseedIntent, markReseedIntent } from '@/lib/canvasReseedIntent';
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

export function flowVersionQuery(orgId: string, flowId: string, versionId: string | null) {
  return queryOptions({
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

export function useFlowVersion(orgId: string, flowId: string, versionId: string | null) {
  return useQuery(flowVersionQuery(orgId, flowId, versionId));
}

type RevertPayload = {
  flowId: string;
  publishedVersionId: string;
  publishedVersionNumber: number;
  publishedAt: string;
  triggerSecrets?: FlowWithTriggerSecrets['triggerSecrets'];
};

export function useRevertFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  const cache = useWebhookSecretCacheOptional();
  const mutation = useMutation<Omit<RevertPayload, 'triggerSecrets'>, Error, string>({
    // Declared in onMutate, before the request goes out, so the intent is on
    // record no matter how fast the invalidation below turns into a refetch.
    // svc's revert() repoints BOTH draftVersionId and publishedVersionId at the
    // target version in one transaction, so the version id the canvas is about
    // to resolve to is exactly the one being reverted to — which is what makes
    // it safe to name it here rather than trust a bare "expect a reload" flag.
    onMutate: (versionId: string) => {
      markReseedIntent(flowId, versionId, 'revert');
    },
    mutationFn: async (versionId: string) => {
      const res = await client.post<RevertPayload>(
        `/organizations/${orgId}/flows/${flowId}/revert/${versionId}`,
      );
      return takeSecrets(res.data, cache?.bulkSet);
    },
    // A revert that failed reloads nothing, so its declaration must not survive
    // to authorize replacing the canvas if that version id later arrives from
    // some other cause.
    onError: () => clearReseedIntent(flowId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: flowTriggersQueryKey(orgId, flowId) });
      void qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
      void qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: ['flowVersions', orgId, flowId] });
      // The Run dialog asks for the inputs of the published version (web-041-08).
      void qc.invalidateQueries({ queryKey: flowInterfaceQueryKey(orgId, flowId) });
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
