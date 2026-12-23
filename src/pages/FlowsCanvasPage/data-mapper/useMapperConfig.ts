import { useState, useCallback } from 'react';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/components/data-mapper/field-mapping.dto';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import { DEFAULT_AI_CONFIG } from './defaults';
import { dynamicPath, movedPath, withDynamicFieldRenamed } from './dmUtils';
import type { AiConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/ai-config.dto';

export interface UseMapperConfigResult {
  draft: DataMapperConfigDTO;
  /**
   * The last-committed (saved) snapshot. Upstream source syncs persist
   * `{ ...snapshot, source: next }` rather than `{ ...draft, source: next }`
   * so uncommitted in-modal edits are never silently flushed to disk as a
   * side-effect of the background upstream fetch.
   */
  snapshot: DataMapperConfigDTO;
  isDirty: boolean;
  setSource: (s: SchemaConfigDTO) => void;
  /**
   * Update `source` without marking the modal dirty. Use for refreshed
   * upstream sample/schema snapshots — they're operator data, not user
   * authoring, and should not gate the modal's discard confirmation.
   * Both draft and snapshot move forward in lockstep.
   */
  syncSourceSilently: (s: SchemaConfigDTO) => void;
  /** `moved`: the field that got another path, or none any more. Its mappings follow. */
  setTarget: (t: SchemaConfigDTO, moved?: { from: string; to: string | null }) => void;
  addMapping: (m: FieldMappingDTO) => void;
  removeMapping: (id: string) => void;
  updateMapping: (id: string, patch: Partial<FieldMappingDTO>) => void;
  reset: (next: DataMapperConfigDTO) => void;
  commit: () => DataMapperConfigDTO;
  addDynamicField: (f: DynamicFieldDTO) => void;
  /** The mappings that start from the field go with it. */
  removeDynamicField: (id: string) => void;
  updateDynamicField: (id: string, patch: Partial<DynamicFieldDTO>) => void;
  /** The AI mode comes with the settings that its pane shows: svc refuses it without any. */
  setMode: (mode: 'manual' | 'ai') => void;
  setAiConfig: (ai: AiConfigDTO) => void;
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
/**
 * draft + snapshot live in ONE combined state object (not two independent
 * useState calls). `syncSourceSilently` needs to read both atomically to
 * decide whether the modal was clean *before* the silent sync — two separate
 * setters each produce their own fresh spread object even when the modal was
 * clean, which would make draft/snapshot reference-diverge (and isDirty
 * incorrectly flip true) purely as an artifact of two independent updates,
 * never an actual edit. A single state object rules that out structurally.
 */
interface MapperConfigPair {
  draft: DataMapperConfigDTO;
  snapshot: DataMapperConfigDTO;
}

export function useMapperConfig(initial: DataMapperConfigDTO): UseMapperConfigResult {
  const [{ draft, snapshot }, setPair] = useState<MapperConfigPair>({ draft: initial, snapshot: initial });

  const setSource = useCallback(
    (s: SchemaConfigDTO) => setPair((p) => ({ ...p, draft: { ...p.draft, source: s } })),
    [],
  );
  const syncSourceSilently = useCallback((s: SchemaConfigDTO) => {
    setPair((p) => {
      const wasClean = p.draft === p.snapshot;
      const nextSnapshot = { ...p.snapshot, source: s };
      // Clean modal: advance draft to the SAME reference as the new snapshot
      // so isDirty (reference equality) correctly stays false. Dirty modal:
      // keep the pending edit in draft, just refresh its source field.
      const nextDraft = wasClean ? nextSnapshot : { ...p.draft, source: s };
      return { draft: nextDraft, snapshot: nextSnapshot };
    });
  }, []);
  const setTarget = useCallback(
    (t: SchemaConfigDTO, moved?: { from: string; to: string | null }) =>
      setPair((p) => ({
        ...p,
        draft: {
          ...p.draft,
          target: t,
          mappings: moved
            ? p.draft.mappings.flatMap((m) => {
                const targetPath = m.scope === '$' ? movedPath(m.targetPath, moved.from, moved.to) : m.targetPath;
                return targetPath === null ? [] : [{ ...m, targetPath }];
              })
            : p.draft.mappings,
        },
      })),
    [],
  );
  const addMapping = useCallback(
    (m: FieldMappingDTO) =>
      setPair((p) => ({ ...p, draft: { ...p.draft, mappings: [...p.draft.mappings, m] } })),
    [],
  );
  const removeMapping = useCallback(
    (id: string) =>
      setPair((p) => ({
        ...p,
        draft: { ...p.draft, mappings: p.draft.mappings.filter((x) => x.id !== id) },
      })),
    [],
  );
  const updateMapping = useCallback(
    (id: string, patch: Partial<FieldMappingDTO>) =>
      setPair((p) => ({
        ...p,
        draft: {
          ...p.draft,
          mappings: p.draft.mappings.map((x) => (x.id === id ? { ...x, ...patch } : x)),
        },
      })),
    [],
  );
  const reset = useCallback((next: DataMapperConfigDTO) => {
    setPair({ draft: next, snapshot: next });
  }, []);
  /** Snapshots the current draft; returns it for the caller to persist. `isDirty` clears on the next render. */
  const commit = useCallback(() => {
    setPair((p) => ({ draft: p.draft, snapshot: p.draft }));
    return draft;
  }, [draft]);

  const addDynamicField = useCallback(
    (f: DynamicFieldDTO) =>
      setPair((p) => ({ ...p, draft: { ...p.draft, dynamicFields: [...p.draft.dynamicFields, f] } })),
    [],
  );
  const removeDynamicField = useCallback(
    (id: string) =>
      setPair((p) => {
        const name = p.draft.dynamicFields.find((x) => x.id === id)?.name;
        return {
          ...p,
          draft: {
            ...p.draft,
            dynamicFields: p.draft.dynamicFields.filter((x) => x.id !== id),
            mappings: name === undefined ? p.draft.mappings : p.draft.mappings.filter((m) => movedPath(m.sourcePath, dynamicPath(name), null) !== null),
          },
        };
      }),
    [],
  );
  const updateDynamicField = useCallback(
    (id: string, patch: Partial<DynamicFieldDTO>) =>
      setPair((p) => {
        const from = p.draft.dynamicFields.find((x) => x.id === id)?.name;
        const to = patch.name;
        const isRename = from !== undefined && to !== undefined && from !== to;
        const draft = isRename ? withDynamicFieldRenamed(p.draft, from, to) : p.draft;
        return {
          ...p,
          draft: { ...draft, dynamicFields: draft.dynamicFields.map((x: DynamicFieldDTO) => (x.id === id ? { ...x, ...patch } : x)) },
        };
      }),
    [],
  );
  const setMode = useCallback(
    (mode: 'manual' | 'ai') =>
      setPair((p) => ({ ...p, draft: { ...p.draft, mode, ...(mode === 'ai' && !p.draft.ai && { ai: DEFAULT_AI_CONFIG }) } })),
    [],
  );
  const setAiConfig = useCallback(
    (ai: AiConfigDTO) => setPair((p) => ({ ...p, draft: { ...p.draft, ai } })),
    [],
  );

  // Reference-based dirty check (every state change replaces the object).
  const isDirty = draft !== snapshot;

  return {
    draft,
    snapshot,
    isDirty,
    setSource,
    syncSourceSilently,
    setTarget,
    addMapping,
    removeMapping,
    updateMapping,
    reset,
    commit,
    addDynamicField,
    removeDynamicField,
    updateDynamicField,
    setMode,
    setAiConfig,
  };
}
