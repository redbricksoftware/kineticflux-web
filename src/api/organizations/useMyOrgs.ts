import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { client } from '@/api/client';
import { useAuthStore } from '@/auth/authStore';
import type { OrganizationDetail } from './types';

interface MyOrg {
  organizationId: string;
  name: string;
  slug: string;
}

interface UseMyOrgsOptions {
  enabled?: boolean;
}

interface UseMyOrgsResult {
  orgs: MyOrg[];
  isLoading: boolean;
  isError: boolean;
}

/**
 * Returns the orgs the current user is a member of, by name.
 *
 * Member org IDs come from the non-null organizationId entries in the user's
 * permission list. Each org is fetched individually using the same cache key as
 * useGetOrg so results are shared. Fetching is deferred until `enabled` is
 * true — callers can pass `{ enabled: open }` to defer until a modal opens.
 */
export function useMyOrgs(options?: UseMyOrgsOptions): UseMyOrgsResult {
  const enabled = options?.enabled ?? true;

  // Select the array by reference so zustand's Object.is render gate fires
  // only when memberships actually change. Deriving inside the selector would
  // return a freshly-mapped array on every render.
  const userPermissions = useAuthStore((s) => s.userPermissions);

  const orgIds = useMemo(
    () =>
      [
        ...new Set(
          userPermissions.flatMap((e) => (e.organizationId !== null ? [e.organizationId] : [])),
        ),
      ],
    [userPermissions],
  );

  const results = useQueries({
    queries: orgIds.map((id) => ({
      queryKey: ['organizations', id] as const,
      enabled,
      queryFn: async () => (await client.get<OrganizationDetail>(`/organizations/${id}`)).data,
    })),
  });

  const orgs = results.flatMap((r) =>
    r.data
      ? [
          {
            organizationId: r.data.organizationId,
            name: r.data.name,
            slug: r.data.slug,
          },
        ]
      : [],
  );

  return {
    orgs,
    isLoading: results.some((r) => r.isLoading),
    isError: results.some((r) => r.isError),
  };
}
