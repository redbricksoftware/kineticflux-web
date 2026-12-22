import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import { useAuthStore } from '@/auth/authStore';
import { normalizeEnvelope } from '@/api/lib/list-envelope';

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

const PAGE_SIZE = 100;

/** Of all that svc lets the caller see, which for platform staff is every organization. */
async function namesOf(orgIds: string[]): Promise<MyOrg[]> {
  const wanted = new Set(orgIds);
  const found: MyOrg[] = [];
  for (let page = 1; ; page++) {
    const res = await client.get('/organizations', { params: { page, pageSize: PAGE_SIZE } });
    const { items, total } = normalizeEnvelope(res.data, ({ organizationId, name, slug }: MyOrg): MyOrg => ({ organizationId, name, slug }));
    found.push(...items.filter((o) => wanted.has(o.organizationId)));
    if (found.length >= wanted.size || items.length === 0 || page * PAGE_SIZE >= total) return found;
  }
}

/**
 * Returns the orgs the current user is a member of, by name.
 *
 * Member org IDs come from the non-null organizationId entries in the user's
 * permission list, the names from GET /organizations: unlike /organizations/:orgId
 * that answers also for an org whose consent the user has yet to give, which is
 * given by switching to it (web-011-01). If it fails, `orgs` has the ids as names,
 * so that one can still switch. Fetching is deferred until `enabled` is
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

  const { data, isLoading, isError } = useQuery({
    queryKey: ['organizations', 'mine', orgIds],
    enabled: enabled && orgIds.length > 0,
    queryFn: () => namesOf(orgIds),
  });

  return {
    orgs: data ?? (isError ? orgIds.map((id) => ({ organizationId: id, name: id, slug: '' })) : []),
    isLoading,
    isError,
  };
}
