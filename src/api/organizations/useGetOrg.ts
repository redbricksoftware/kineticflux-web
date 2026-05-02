import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { OrganizationDetail } from './types';

export function useGetOrg(orgId: string | undefined) {
  return useQuery({
    queryKey: ['organizations', orgId],
    enabled: Boolean(orgId),
    queryFn: async () =>
      (await client.get<OrganizationDetail>(`/organizations/${orgId}`)).data,
  });
}
