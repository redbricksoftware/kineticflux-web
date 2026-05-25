import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';

export interface DeletedFlowRow {
  flowId: string;
  name: string;
  organizationId: string;
  organizationName: string;
  externalOrgId: string | null;
  deletedAt: string;
  deletedByUserId: string | null;
  deletedByEmail: string | null;
}

export function useDeletedFlows(orgId: string | null) {
  return useQuery<DeletedFlowRow[]>({
    queryKey: ['platform', 'deletedFlows', orgId],
    enabled: !!orgId,
    staleTime: 30_000,
    queryFn: async () => {
      const r = await client.get<DeletedFlowRow[]>(
        `/admin/organizations/${orgId}/flows/deleted`,
      );
      return r.data;
    },
  });
}

export function useRestoreFlow() {
  const qc = useQueryClient();
  return useMutation<void, Error, { orgId: string; flowId: string }>({
    mutationFn: async ({ orgId, flowId }) => {
      await client.post(`/admin/organizations/${orgId}/flows/${flowId}/restore`);
    },
    onSuccess: (_data, { orgId }) => {
      void qc.invalidateQueries({ queryKey: ['platform', 'deletedFlows', orgId] });
    },
  });
}
