import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';

/**
 * Matches svc's DeletedFlowRowDTO.
 * Fields svc does NOT return (org/email) are optional so callers that
 * augment the row client-side can still use the same type.
 */
export interface DeletedFlowRow {
  flowId: string;
  name: string;
  deletedAt: string;
  deletedByUserId: string | null;
  // svc does not return these — optional to avoid runtime undefined access
  organizationId?: string;
  organizationName?: string;
  externalOrgId?: string | null;
  deletedByEmail?: string | null;
}

/** Matches svc's DeletedFlowsListDTO envelope. */
interface DeletedFlowsEnvelope {
  items: DeletedFlowRow[];
  total: number;
  limit: number;
  offset: number;
}

export function useDeletedFlows(orgId: string | null) {
  return useQuery<DeletedFlowRow[]>({
    queryKey: ['platform', 'deletedFlows', orgId],
    enabled: !!orgId,
    staleTime: 30_000,
    queryFn: async () => {
      const r = await client.get<DeletedFlowsEnvelope>(
        `/admin/organizations/${orgId}/flows/deleted`,
      );
      return r.data.items;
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
