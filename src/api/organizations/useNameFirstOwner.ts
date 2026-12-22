import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';

/** Makes the holder of an existing account the owner. Works once per organization (D12). */
export function useNameFirstOwner(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (email: string) => {
      await client.post(`/organizations/${orgId}/first-owner`, { email });
    },
    onError: () => {}, // the dialog shows the error, so the global alert would repeat it
    // Also refetches the members and the member count.
    onSuccess: () => qc.invalidateQueries({ queryKey: ['organizations'] }),
  });
}
