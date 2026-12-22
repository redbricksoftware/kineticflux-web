import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type { CreateOrgPayload, OrganizationDetail } from './types';

export function useCreateOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateOrgPayload) =>
      (await client.post<OrganizationDetail>('/organizations', payload)).data,
    onError: shownByCaller,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
}
