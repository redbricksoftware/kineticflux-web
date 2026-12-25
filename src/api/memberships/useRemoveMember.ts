import { client } from '@/api/client';
import { useInvalidatingMutation } from '@/api/lib/queryFactories';

export function useRemoveMember(orgId: string) {
  return useInvalidatingMutation(
    async (membershipId: string) => {
      await client.delete(`/organizations/${orgId}/memberships/${membershipId}`);
    },
    { invalidateKeys: [['organizations', orgId, 'memberships'], ['organizations']], useShownByCaller: false },
  );
}
