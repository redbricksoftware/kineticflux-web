import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';

/** Makes the holder of an existing account the owner. Works once per organization (D12). */
export function useNameFirstOwner(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (email: string) => {
      await client.post(`/organizations/${orgId}/first-owner`, { email });
    },
    onError: shownByCaller,
    // Also refetches the members and the member count.
    onSuccess: () => qc.invalidateQueries({ queryKey: ['organizations'] }),
  });
}
