import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { FlowVersionDetailDTO, FlowVersionRowDTO } from '@kineticflux/shared-dto/dist/runs/flowVersion.entity';
import { client } from '@/api/client';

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

export function useRevertFlow(orgId: string, flowId: string) {
  return {
    revert: async (versionId: string) => {
      const res = await client.post<{ flowId: string; publishedVersionId: string; publishedVersionNumber: number; publishedAt: string }>(
        `/organizations/${orgId}/flows/${flowId}/revert/${versionId}`,
      );
      return res.data;
    },
  };
}
