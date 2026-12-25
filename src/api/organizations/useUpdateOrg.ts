import { client } from '@/api/client';
import { useInvalidatingMutation } from '@/api/lib/queryFactories';
import type { OrganizationDetail, UpdateOrgPayload } from './types';

export function useUpdateOrg(orgId: string) {
  return useInvalidatingMutation(
    async (payload: UpdateOrgPayload) =>
      (await client.patch<OrganizationDetail>(`/organizations/${orgId}`, payload)).data,
    { invalidateKeys: [['organizations', orgId], ['organizations']], useShownByCaller: false },
  );
}
