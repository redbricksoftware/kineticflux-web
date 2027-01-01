import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { OrganizationDetail } from './types';

export function useGetOrg(orgId: string | undefined) {
  return useQuery({
    queryKey: ['organizations', orgId],
    enabled: Boolean(orgId),
    staleTime: 5 * 60_000,
    queryFn: async () =>
      (await client.get<OrganizationDetail>(`/organizations/${orgId}`)).data,
  });
}
