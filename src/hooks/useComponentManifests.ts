import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { getComponents } from '@/api/components';

export const componentsQueryKey = (orgId: string | null) => ['components', orgId] as const;

/** `orgId` is empty while it is not known, and null for no organization (a platform administrator only). */
export function useComponentManifests(orgId: string | null) {
  return useQuery({
    queryKey: componentsQueryKey(orgId),
    queryFn: () => getComponents(orgId),
    enabled: orgId !== '',
    // web-20-F5: allow refetch on mount so a new canvas session picks up newly
    // deployed components; staleTime of 5 min prevents unnecessary re-fetches
    // within a single session but won't hide a component deployed after a tab
    // reload.
    staleTime: 5 * 60 * 1000,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnMount: true,
    // The same catalog for everybody, with nothing of the organization in it. Without it the steps
    // of a flow, which svc still gives, would have no fields.
    meta: { keepWhenRefused: true },
  });
}

export function useManifest(componentId: string): ComponentManifestDTO | undefined {
  const orgId = useActiveOrgId() ?? '';
  const { data } = useComponentManifests(orgId);
  return useMemo(() => data?.find((m) => m.componentId === componentId), [data, componentId]);
}

/**
 * Returns all manifests keyed by componentId. Stable reference when data hasn't
 * changed. Pass `orgIdOverride` when the caller knows the org better than the
 * route heuristic does — e.g. the save-as-template modal keys off the flow's own
 * organizationId so the manifest-driven secret scan (scanFields) works even on
 * routes `useActiveOrgId` can't resolve. Empty override → falls back to the
 * active org (manifests are the same global catalog for every org). `null` reads them
 * without an organization, for the pages of a platform administrator.
 */
export function useManifests(orgIdOverride?: string | null): Map<string, ComponentManifestDTO> {
  const activeOrgId = useActiveOrgId() ?? '';
  const orgId = orgIdOverride === null ? null : orgIdOverride || activeOrgId;
  const { data } = useComponentManifests(orgId);
  return useMemo(() => {
    const map = new Map<string, ComponentManifestDTO>();
    if (data) {
      for (const m of data) map.set(m.componentId, m);
    }
    return map;
  }, [data]);
}
