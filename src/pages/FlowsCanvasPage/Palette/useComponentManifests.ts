import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { getComponents } from '@/api/components';

export const componentsQueryKey = (orgId: string) => ['components', orgId] as const;

export function useComponentManifests(orgId: string) {
  return useQuery({
    queryKey: componentsQueryKey(orgId),
    queryFn: () => getComponents(orgId),
    enabled: Boolean(orgId),
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
}

export function useManifest(componentId: string): ComponentManifestDTO | undefined {
  const orgId = useActiveOrgId() ?? '';
  const { data } = useComponentManifests(orgId);
  return useMemo(() => data?.find((m) => m.componentId === componentId), [data, componentId]);
}

/** Returns all manifests keyed by componentId. Stable reference when data hasn't changed. */
export function useManifests(): Map<string, ComponentManifestDTO> {
  const orgId = useActiveOrgId() ?? '';
  const { data } = useComponentManifests(orgId);
  return useMemo(() => {
    const map = new Map<string, ComponentManifestDTO>();
    if (data) {
      for (const m of data) map.set(m.componentId, m);
    }
    return map;
  }, [data]);
}
