import { useState, useCallback, useEffect } from 'react';
import type {
  DataMapperConfigDTO,
  FieldMappingDTO,
  SchemaConfigDTO,
} from '@integrationbuilder/shared-dto';

export interface UseMapperConfigResult {
  draft: DataMapperConfigDTO;
  isDirty: boolean;
  setSource: (s: SchemaConfigDTO) => void;
  setTarget: (t: SchemaConfigDTO) => void;
  addMapping: (m: FieldMappingDTO) => void;
  removeMapping: (id: string) => void;
  updateMapping: (id: string, patch: Partial<FieldMappingDTO>) => void;
  reset: (initial: DataMapperConfigDTO) => void;
  commit: () => DataMapperConfigDTO;
}

export function useMapperConfig(initial: DataMapperConfigDTO): UseMapperConfigResult {
  const [draft, setDraft] = useState<DataMapperConfigDTO>(initial);
  const [snapshot, setSnapshot] = useState<DataMapperConfigDTO>(initial);

  // If parent passes a fresh `initial` (modal reopened on a different node), reseed.
  /* eslint-disable react-hooks/set-state-in-effect -- intentional reseed when caller swaps the committed config */
  useEffect(() => {
    setDraft(initial);
    setSnapshot(initial);
  }, [initial]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const setSource = useCallback(
    (s: SchemaConfigDTO) => setDraft((d) => ({ ...d, source: s })),
    [],
  );
  const setTarget = useCallback(
    (t: SchemaConfigDTO) => setDraft((d) => ({ ...d, target: t })),
    [],
  );
  const addMapping = useCallback(
    (m: FieldMappingDTO) => setDraft((d) => ({ ...d, mappings: [...d.mappings, m] })),
    [],
  );
  const removeMapping = useCallback(
    (id: string) =>
      setDraft((d) => ({ ...d, mappings: d.mappings.filter((x) => x.id !== id) })),
    [],
  );
  const updateMapping = useCallback(
    (id: string, patch: Partial<FieldMappingDTO>) =>
      setDraft((d) => ({
        ...d,
        mappings: d.mappings.map((x) => (x.id === id ? { ...x, ...patch } : x)),
      })),
    [],
  );
  const reset = useCallback((next: DataMapperConfigDTO) => {
    setDraft(next);
    setSnapshot(next);
  }, []);
  const commit = useCallback(() => {
    setSnapshot(draft);
    return draft;
  }, [draft]);

  // Reference-based dirty check (every state change replaces the object).
  const isDirty = draft !== snapshot;

  return {
    draft,
    isDirty,
    setSource,
    setTarget,
    addMapping,
    removeMapping,
    updateMapping,
    reset,
    commit,
  };
}
