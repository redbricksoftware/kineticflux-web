import { useState, useCallback } from 'react';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/field-mapping.dto';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-config.dto';

export interface UseMapperConfigResult {
  draft: DataMapperConfigDTO;
  isDirty: boolean;
  setSource: (s: SchemaConfigDTO) => void;
  /**
   * Update `source` without marking the modal dirty. Use for refreshed
   * upstream sample/schema snapshots — they're operator data, not user
   * authoring, and should not gate the modal's discard confirmation.
   * Both draft and snapshot move forward in lockstep.
   */
  syncSourceSilently: (s: SchemaConfigDTO) => void;
  setTarget: (t: SchemaConfigDTO) => void;
  addMapping: (m: FieldMappingDTO) => void;
  removeMapping: (id: string) => void;
  updateMapping: (id: string, patch: Partial<FieldMappingDTO>) => void;
  reset: (next: DataMapperConfigDTO) => void;
  commit: () => DataMapperConfigDTO;
}

/**
 * Manages a draft `DataMapperConfigDTO` for the Data Mapper modal: an internal
 * snapshot tracks the last committed value so `isDirty` is reference-equality
 * cheap, and `commit()` returns the current draft for the caller to persist.
 *
 * **The `initial` prop is read once at mount.** To reseed the hook (e.g., the
 * modal is reopened on a different node), unmount and remount the component
 * via React's `key` pattern at the call site:
 *
 *   <DataMapperModal key={nodeId} initial={node.data.config} ... />
 *
 * This avoids the foot-gun of a `useEffect` reseed clobbering in-modal edits
 * whenever a parent re-renders and creates a fresh `initial` object reference.
 */
export function useMapperConfig(initial: DataMapperConfigDTO): UseMapperConfigResult {
  const [draft, setDraft] = useState<DataMapperConfigDTO>(initial);
  const [snapshot, setSnapshot] = useState<DataMapperConfigDTO>(initial);

  const setSource = useCallback(
    (s: SchemaConfigDTO) => setDraft((d) => ({ ...d, source: s })),
    [],
  );
  const syncSourceSilently = useCallback((s: SchemaConfigDTO) => {
    setDraft((d) => ({ ...d, source: s }));
    setSnapshot((d) => ({ ...d, source: s }));
  }, []);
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
  /** Snapshots the current draft; returns it for the caller to persist. `isDirty` clears on the next render. */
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
    syncSourceSilently,
    setTarget,
    addMapping,
    removeMapping,
    updateMapping,
    reset,
    commit,
  };
}
