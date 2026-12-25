import { client } from '@/api/client';
import { useInvalidatingMutation } from '@/api/lib/queryFactories';
import type { OrganizationDetail } from './types';

export function useDeleteOrg(orgId: string) {
  return useInvalidatingMutation(
    async () => (await client.delete<OrganizationDetail>(`/organizations/${orgId}`)).data,
    { invalidateKeys: [['organizations'], ['organizations', orgId]], useShownByCaller: false },
  );
}
