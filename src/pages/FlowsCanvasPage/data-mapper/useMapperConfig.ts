import { useState, useCallback } from 'react';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/components/data-mapper/field-mapping.dto';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import { DEFAULT_AI_CONFIG } from './defaults';
import { dynamicPath, movedPath, withDynamicFieldRenamed } from './dmUtils';
import { isSameUpstream } from './useUpstreamSourceSync';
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
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  setSource: (s: SchemaConfigDTO) => void;
  /**
   * Update `source` without marking the modal dirty. Use for refreshed
   * upstream sample/schema snapshots — they're operator data, not user
   * authoring, and should not gate the modal's discard confirmation.
   * Both draft and snapshot move forward in lockstep.
   */
  syncSourceSilently: (s: SchemaConfigDTO) => void;
  /** The fields of the upstream step chosen in the draft have arrived: not an edit of its own. */
  fillSource: (s: SchemaConfigDTO) => void;
  /** `moved`: the field that got another path, or none any more. Its mappings follow. */
  setTarget: (t: SchemaConfigDTO, moved?: { from: string; to: string | null }) => void;
  /** Atomically adds/updates target schema and adds (or replaces) a mapping as one undo step. */
  setTargetAndAddMapping: (t: SchemaConfigDTO, m: FieldMappingDTO) => void;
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
const MAX_MAPPER_HISTORY = 50;
const RENAME_COALESCE_WINDOW_MS = 500;

interface MapperConfigPair {
  draft: DataMapperConfigDTO;
  snapshot: DataMapperConfigDTO;
  past: DataMapperConfigDTO[];
  future: DataMapperConfigDTO[];
  coalesceKey: string | null;
  coalesceAt: number;
}

function pushDraft(
  p: MapperConfigPair,
  nextDraft: DataMapperConfigDTO,
  coalesceKey: string | null = null,
): MapperConfigPair {
  const now = Date.now();
  if (coalesceKey !== null && p.coalesceKey === coalesceKey && now - p.coalesceAt < RENAME_COALESCE_WINDOW_MS) {
    return { ...p, draft: nextDraft, future: [], coalesceAt: now };
  }
  const past = [...p.past, p.draft];
  if (past.length > MAX_MAPPER_HISTORY) past.splice(0, past.length - MAX_MAPPER_HISTORY);
  return { ...p, draft: nextDraft, past, future: [], coalesceKey, coalesceAt: now };
}

/** An undo must not bring back the old fields of an upstream step. Keeps `before` one object, for `isDirty`. */
function withSourceFilled(entries: DataMapperConfigDTO[], s: SchemaConfigDTO, before?: DataMapperConfigDTO, after?: DataMapperConfigDTO): DataMapperConfigDTO[] {
  return entries.map((entry) => {
    if (after && entry === before) return after;
    return isSameUpstream(entry.source, s) ? { ...entry, source: s } : entry;
  });
}

function withMappingReplaced(mappings: FieldMappingDTO[], next: FieldMappingDTO): FieldMappingDTO[] {
  return [...mappings.filter((x) => !(x.scope === next.scope && x.targetPath === next.targetPath)), next];
}

export function useMapperConfig(initial: DataMapperConfigDTO): UseMapperConfigResult {
  const [{ draft, snapshot, past, future }, setPair] = useState<MapperConfigPair>({
    draft: initial,
    snapshot: initial,
    past: [],
    future: [],
    coalesceKey: null,
    coalesceAt: 0,
  });

  const undo = useCallback(() => {
    setPair((p) => {
      if (p.past.length === 0) return p;
      const prev = p.past[p.past.length - 1]!;
      return {
        ...p,
        draft: prev,
        past: p.past.slice(0, -1),
        future: [...p.future, p.draft],
        coalesceKey: null,
        coalesceAt: 0,
      };
    });
  }, []);

  const redo = useCallback(() => {
    setPair((p) => {
      if (p.future.length === 0) return p;
      const next = p.future[p.future.length - 1]!;
      return {
        ...p,
        draft: next,
        past: [...p.past, p.draft],
        future: p.future.slice(0, -1),
        coalesceKey: null,
        coalesceAt: 0,
      };
    });
  }, []);

  const setSource = useCallback(
    (s: SchemaConfigDTO) => setPair((p) => pushDraft(p, { ...p.draft, source: s })),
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
      return {
        ...p,
        draft: nextDraft,
        snapshot: nextSnapshot,
        past: withSourceFilled(p.past, s, p.snapshot, nextSnapshot),
        future: withSourceFilled(p.future, s, p.snapshot, nextSnapshot),
      };
    });
  }, []);
  const fillSource = useCallback(
    (s: SchemaConfigDTO) =>
      setPair((p) => ({
        ...p,
        draft: { ...p.draft, source: s },
        past: withSourceFilled(p.past, s),
        future: withSourceFilled(p.future, s),
      })),
    [],
  );
  const setTarget = useCallback(
    (t: SchemaConfigDTO, moved?: { from: string; to: string | null }) =>
      setPair((p) =>
        pushDraft(
          p,
          {
            ...p.draft,
            target: t,
            mappings: moved
              ? p.draft.mappings.flatMap((m) => {
                  const targetPath = m.scope === '$' ? movedPath(m.targetPath, moved.from, moved.to) : m.targetPath;
                  return targetPath === null ? [] : [{ ...m, targetPath }];
                })
              : p.draft.mappings,
          },
          moved && moved.to !== null ? 'target-rename' : null,
        ),
      ),
    [],
  );
  const setTargetAndAddMapping = useCallback(
    (t: SchemaConfigDTO, m: FieldMappingDTO) =>
      setPair((p) =>
        pushDraft(p, {
          ...p.draft,
          target: t,
          mappings: withMappingReplaced(p.draft.mappings, m),
        }),
      ),
    [],
  );
  const addMapping = useCallback(
    (m: FieldMappingDTO) =>
      setPair((p) =>
        pushDraft(p, {
          ...p.draft,
          mappings: withMappingReplaced(p.draft.mappings, m),
        }),
      ),
    [],
  );
  const removeMapping = useCallback(
    (id: string) =>
      setPair((p) => {
        const nextMappings = p.draft.mappings.filter((x) => x.id !== id);
        if (nextMappings.length === p.draft.mappings.length) return p;
        return pushDraft(p, { ...p.draft, mappings: nextMappings });
      }),
    [],
  );
  const updateMapping = useCallback(
    (id: string, patch: Partial<FieldMappingDTO>) =>
      setPair((p) =>
        pushDraft(p, {
          ...p.draft,
          mappings: p.draft.mappings.map((x) => (x.id === id ? { ...x, ...patch } : x)),
        }),
      ),
    [],
  );
  const reset = useCallback((next: DataMapperConfigDTO) => {
    setPair({ draft: next, snapshot: next, past: [], future: [], coalesceKey: null, coalesceAt: 0 });
  }, []);
  /** Snapshots the current draft; returns it for the caller to persist. `isDirty` clears on the next render. */
  const commit = useCallback(() => {
    setPair((p) => ({ ...p, draft: p.draft, snapshot: p.draft }));
    return draft;
  }, [draft]);

  const addDynamicField = useCallback(
    (f: DynamicFieldDTO) =>
      setPair((p) => pushDraft(p, { ...p.draft, dynamicFields: [...p.draft.dynamicFields, f] })),
    [],
  );
  const removeDynamicField = useCallback(
    (id: string) =>
      setPair((p) => {
        const name = p.draft.dynamicFields.find((x) => x.id === id)?.name;
        return pushDraft(p, {
          ...p.draft,
          dynamicFields: p.draft.dynamicFields.filter((x) => x.id !== id),
          mappings: name === undefined ? p.draft.mappings : p.draft.mappings.filter((m) => movedPath(m.sourcePath, dynamicPath(name), null) !== null),
        });
      }),
    [],
  );
  const updateDynamicField = useCallback(
    (id: string, patch: Partial<DynamicFieldDTO>) =>
      setPair((p) => {
        const from = p.draft.dynamicFields.find((x) => x.id === id)?.name;
        const to = patch.name;
        const isRename = from !== undefined && to !== undefined && from !== to;
        const nextBase = isRename ? withDynamicFieldRenamed(p.draft, from, to) : p.draft;
        return pushDraft(
          p,
          { ...nextBase, dynamicFields: nextBase.dynamicFields.map((x: DynamicFieldDTO) => (x.id === id ? { ...x, ...patch } : x)) },
          isRename ? `dynamic-rename:${id}` : null,
        );
      }),
    [],
  );
  const setMode = useCallback(
    (mode: 'manual' | 'ai') =>
      setPair((p) => pushDraft(p, { ...p.draft, mode, ...(mode === 'ai' && !p.draft.ai && { ai: DEFAULT_AI_CONFIG }) })),
    [],
  );
  const setAiConfig = useCallback(
    (ai: AiConfigDTO) => setPair((p) => pushDraft(p, { ...p.draft, ai })),
    [],
  );

  // Reference-based dirty check (every state change replaces the object).
  const isDirty = draft !== snapshot;

  return {
    draft,
    snapshot,
    isDirty,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undo,
    redo,
    setSource,
    syncSourceSilently,
    fillSource,
    setTarget,
    setTargetAndAddMapping,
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
