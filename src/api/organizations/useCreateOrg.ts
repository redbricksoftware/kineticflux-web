import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CreateOrgPayload, OrganizationDetail } from './types';

export function useCreateOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateOrgPayload) =>
      (await client.post<OrganizationDetail>('/organizations', payload)).data,
    onError: () => {}, // the dialog shows the error, so the global alert would repeat it
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
}
