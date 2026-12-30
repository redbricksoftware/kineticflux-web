import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';

interface OrgCreation {
  multipleAllowed: boolean;
  available: boolean;
}

/** Whether this installation takes another organization. Under `organizations`, so that creating or deleting one asks again. */
export function useOrgCreation(enabled: boolean) {
  return useQuery({
    queryKey: ['organizations', 'creation'],
    queryFn: async () => (await client.get<OrgCreation>('/organizations/creation')).data,
    enabled,
  });
}
