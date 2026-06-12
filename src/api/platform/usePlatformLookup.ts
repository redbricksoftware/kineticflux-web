import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type {
  PlatformLookupUserListDTO,
  PlatformLookupOrgListDTO,
  PlatformLookupUserMembershipListDTO,
} from '@kineticflux/shared-dto/platform/platformLookup.dto';

export function useLookupUsers(q: string) {
  // Trim once so key + request both use the clean value (web-06-F3).
  const query = q.trim();
  return useQuery<PlatformLookupUserListDTO>({
    queryKey: ['platform', 'lookup', 'users', query],
    enabled: query.length >= 2,
    queryFn: async () => {
      const r = await client.get<PlatformLookupUserListDTO>('/platform/lookup/users', {
        params: { q: query, limit: 10 },
      });
      return r.data;
    },
  });
}

export function useLookupOrgs(q: string) {
  // Trim once so key + request both use the clean value (web-06-F3).
  const query = q.trim();
  return useQuery<PlatformLookupOrgListDTO>({
    queryKey: ['platform', 'lookup', 'orgs', query],
    enabled: query.length >= 2,
    queryFn: async () => {
      const r = await client.get<PlatformLookupOrgListDTO>('/platform/lookup/organizations', {
        params: { q: query, limit: 10 },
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
