/* eslint-disable react-refresh/only-export-components -- context + hook co-locate per React context pattern */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useComponentManifests } from '@/hooks/useComponentManifests';
import { translateManifest } from '@/hooks/useTranslatedManifests';

/** Map of componentId → translated ComponentManifestDTO, computed ONCE for the
 *  whole canvas (not per-node) and shared by reference. Replaces N independent
 *  per-ComponentNode calls to useTranslatedManifest(s)(), each of which used to
 *  re-run translateManifest over every manifest in the catalog (WEB-PERF-006). */
export type TranslatedManifestsMap = ReadonlyMap<string, ComponentManifestDTO>;

const emptyMap: TranslatedManifestsMap = new Map();

const TranslatedManifestsContext = createContext<TranslatedManifestsMap>(emptyMap);

/** `orgId` where the route does not tell one, null for none, see `useComponentManifests`. */
export function TranslatedManifestsProvider({ orgId: givenOrgId, children }: { orgId?: string | null; children: ReactNode }) {
  const { t } = useTranslation('components');
  const activeOrgId = useActiveOrgId() ?? '';
  const orgId = givenOrgId === null ? null : givenOrgId || activeOrgId;
  const { data } = useComponentManifests(orgId);

  const value = useMemo<TranslatedManifestsMap>(() => {
    const map = new Map<string, ComponentManifestDTO>();
    if (data) {
      for (const m of data) map.set(m.componentId, translateManifest(m, t));
    }
    return map;
  }, [data, t]);

  return (
    <TranslatedManifestsContext.Provider value={value}>
      {children}
    </TranslatedManifestsContext.Provider>
  );
}

/** Whole translated-manifest map — a shared reference across every node instance. */
export function useTranslatedManifestsCtx(): TranslatedManifestsMap {
  return useContext(TranslatedManifestsContext);
}

/** O(1) lookup of a single translated manifest by componentId (no per-node re-translation). */
export function useTranslatedManifestCtx(componentId: string): ComponentManifestDTO | undefined {
  return useContext(TranslatedManifestsContext).get(componentId);
}

/**
 * For what is given the manifests of the page, which are in English: the same ones in the
 * language of the user. A component that is not in the translated catalog stays as it is.
 */
export function useInUserLanguage(manifests: ReadonlyMap<string, ComponentManifestDTO> | undefined): TranslatedManifestsMap | undefined {
  const translated = useTranslatedManifestsCtx();
  return useMemo(
    () => manifests && new Map([...manifests].map(([id, manifest]) => [id, translated.get(id) ?? manifest])),
    [manifests, translated],
  );
}
