import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { OrganizationDetail } from './types';

export function useDeleteOrg(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await client.delete<OrganizationDetail>(`/organizations/${orgId}`)).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['organizations'] });
      void qc.invalidateQueries({ queryKey: ['organizations', orgId] });
    },
  });
}
