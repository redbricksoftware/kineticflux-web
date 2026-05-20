import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type {
  PlatformLookupUserListDTO,
  PlatformLookupOrgListDTO,
  PlatformLookupUserMembershipListDTO,
} from '@kineticflux/shared-dto/dist/platform/platformLookup.dto';

export function useLookupUsers(q: string) {
  return useQuery<PlatformLookupUserListDTO>({
    queryKey: ['platform', 'lookup', 'users', q],
    enabled: q.trim().length >= 2,
    queryFn: async () => {
      const r = await client.get<PlatformLookupUserListDTO>('/platform/lookup/users', {
        params: { q, limit: 10 },
      });
      return r.data;
    },
  });
}

export function useLookupOrgs(q: string) {
  return useQuery<PlatformLookupOrgListDTO>({
    queryKey: ['platform', 'lookup', 'orgs', q],
    enabled: q.trim().length >= 2,
    queryFn: async () => {
      const r = await client.get<PlatformLookupOrgListDTO>('/platform/lookup/organizations', {
        params: { q, limit: 10 },
      });
      return r.data;
    },
  });
}

export function useLookupUserMemberships(userId: string | null) {
  return useQuery<PlatformLookupUserMembershipListDTO>({
    queryKey: ['platform', 'lookup', 'memberships', userId],
    enabled: !!userId,
    queryFn: async () => {
      const r = await client.get<PlatformLookupUserMembershipListDTO>(
        `/platform/lookup/users/${userId}/memberships`,
      );
      return r.data;
    },
  });
}
