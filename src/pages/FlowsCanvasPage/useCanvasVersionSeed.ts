/**
 * Owns the one place the canvas graph is replaced from the server, and the
 * decision of whether it is allowed to.
 *
 * The canvas reseeds nodes/edges when the flow's resolved version id changes.
 * Before WEB-BUG-0XX that was unconditional — deliberately, because an explicit
 * Revert must replace the canvas even when the user has unsaved edits, and
 * version identity was the only signal available. The cost was that ANY other
 * cause of a version change (another editor's save arriving through a lock
 * toggle's query invalidation) was indistinguishable from a Revert and silently
 * destroyed the in-progress graph.
 *
 * The missing signal now arrives out of band: an intentional reload declares
 * itself through `markReseedIntent` before invalidating the flow query, and this
 * hook consumes that declaration. Everything else that changes the version while
 * the canvas is dirty is surfaced as a conflict instead of applied.
 *
 * Plan: meta/todo_and_plans/2026-08-03-canvas-reseed-unsaved-work-loss.md
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { hashKey } from '@tanstack/react-query';
import type { Edge, Node } from '@xyflow/react';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type { FlowVersionDetailDTO } from '@kineticflux/shared-dto/runs/flowVersion.entity';
import { consumeReseedIntent, type ReseedIntentReason } from '@/lib/canvasReseedIntent';
import { applyUpstreamFlipOnLoad } from './data-mapper/applyUpstreamFlipOnLoad';
import type { FlowVersionConflict } from './SaveConflictDialog';

/** The subset of the flow query result this hook reads. */
export interface FlowVersionSource {
  draftVersion?: unknown;
  publishedVersion?: unknown;
}

/**
 * Resolve the graph data to render in the canvas.
 * After Phase 1 migration, flows return draftVersion with graph data.
 * Falls back to publishedVersion if draftVersion is null (defensive).
 * The 'data' field on Flow no longer exists after the migration.
 */
export function resolveFlowGraph(flow: FlowVersionSource): FlowGraph | null {
  const draftVersion = flow.draftVersion as FlowVersionDetailDTO | null | undefined;
  const publishedVersion = flow.publishedVersion as FlowVersionDetailDTO | null | undefined;
  if (draftVersion?.data) return draftVersion.data;
  if (publishedVersion?.data) return publishedVersion.data;
  return null;
}

export type VersionSeedDecision = 'seed' | 'adopt' | 'conflict' | 'skip';

export interface VersionSeedInputs {
  /** The version the server now resolves to (draft, falling back to published). */
  incomingVersionId: string | null;
  /**
   * The version whose graph is on the canvas. `undefined` — never seeded — is
   * the sentinel that must not collide with a real id or with `null`.
   */
  lastSeededVersionId: string | null | undefined;
  /** Non-null when this exact version change was explicitly asked for. */
  intent: ReseedIntentReason | null;
  dirty: boolean;
  /** The unsaved edits were made on exactly this graph: the assistant had shown it before svc saved it. */
  isBaseOfEdits?: boolean;
  /** The version we have already raised a conflict for, if any. */
  conflictNotifiedVersionId: string | null | undefined;
}

/**
 * The whole rule set, as a pure function so the ordering between "explicitly
 * asked for" and "would destroy unsaved work" is testable without a canvas.
 */
export function decideVersionSeed({
  incomingVersionId,
  lastSeededVersionId,
  intent,
  dirty,
  isBaseOfEdits = false,
  conflictNotifiedVersionId,
}: VersionSeedInputs): VersionSeedDecision {
  // Already on screen. Refetches that leave the graph alone (a lock toggle, a
  // rename) land here, which is most of them.
  if (lastSeededVersionId !== undefined && incomingVersionId === lastSeededVersionId) return 'skip';
  // First load — there is no local work to protect yet (WEB-BUG-001).
  if (lastSeededVersionId === undefined) return 'seed';
  // The user asked for this exact version: Revert, or "discard mine and load
  // theirs". Clobbering is the whole point.
  if (intent !== null) return 'seed';
  // Clean canvas: nothing to lose, so take the server's word.
  if (!dirty) return 'seed';
  // Dirty from here down — never replace the graph.
  if (isBaseOfEdits) return 'adopt';
  // A dialog has to be able to name the version it is about.
  if (incomingVersionId === null) return 'skip';
  // Already raised for this one; a second lock toggle must not re-open it.
  if (conflictNotifiedVersionId === incomingVersionId) return 'skip';
  return 'conflict';
}

function toIsoOrNull(value: unknown): string | null {
  if (!value) return null;
  const date = new Date(value as string);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** `createdByName` comes with GET /flows/:flowId only. */
type NamedVersion = FlowVersionDetailDTO & { createdByName?: string | null };

/**
 * Describe the version that arrived, so the dialog can say who saved it and
 * when. Reuses the 409 payload shape — the user-facing situation is the same
 * one W9.4 already has copy for, just detected on a GET instead of a PATCH.
 */
function describeIncomingVersion(flow: FlowVersionSource, versionId: string): FlowVersionConflict {
  const draft = flow.draftVersion as NamedVersion | null | undefined;
  const published = flow.publishedVersion as NamedVersion | null | undefined;
  const source = draft?.flowVersionId === versionId ? draft : published?.flowVersionId === versionId ? published : null;
  return {
    code: 'FLOW_VERSION_STALE',
    currentVersionId: versionId,
    currentVersionNumber: source?.versionNumber ?? null,
    updatedByUserId: source?.createdByUserId ?? null,
    updatedByName: source?.createdByName ?? null,
    updatedAt: toIsoOrNull(source?.createdAt),
  };
}

export interface UseCanvasVersionSeedArgs {
  flowId: string;
  /** The flow query result; `undefined` while loading. */
  flow: FlowVersionSource | undefined;
  draftVersionId: string | null;
  publishedVersionId: string | null;
  dirty: boolean;
  setNodes: Dispatch<SetStateAction<Node[]>>;
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  setDirty: (dirty: boolean) => void;
  /** A saved graph has replaced the one on the canvas. */
  onApplied?: () => void;
}

export interface UseCanvasVersionSeedResult {
  /**
   * Non-null when a server version arrived that we refused to apply. Rendering
   * it is the caller's job; the canvas graph is untouched either way.
   */
  incomingConflict: FlowVersionConflict | null;
  /** Dismiss the conflict. Canvas untouched, still dirty. The default action. */
  keepEditing: () => void;
  /** Apply the server graph now, discarding local edits. Explicitly destructive. */
  loadTheirs: () => void;
  /** W9.4's optimistic-concurrency token: the version the canvas graph came from. */
  savedVersionIdRef: RefObject<string | null>;
  /**
   * Call after a successful save with the version the PATCH returned. The canvas
   * already shows that graph, so this both advances the save token and stops the
   * post-save refetch from being read as somebody else's change.
   */
  markSaved: (versionId: string) => void;
  /** Call when a graph of the assistant that svc has not saved yet replaces the one on the canvas. */
  markShownUnsaved: (graph: FlowGraph) => void;
  /** Takes note that svc has saved such a graph. Before a save: the refetched flow may not be rendered yet. */
  adoptIfShown: (flow: FlowVersionSource) => boolean;
}

export function useCanvasVersionSeed({
  flowId,
  flow,
  draftVersionId,
  publishedVersionId,
  dirty,
  setNodes,
  setEdges,
  setDirty,
  onApplied,
}: UseCanvasVersionSeedArgs): UseCanvasVersionSeedResult {
  // Sentinels start `undefined` — distinguishable from both a real version id
  // and from `null` (a flow with no version rows), so the first load seeds
  // unconditionally instead of being mistaken for "already showing null".
  const lastSeededVersionIdRef = useRef<string | null | undefined>(undefined);
  const conflictNotifiedVersionIdRef = useRef<string | null | undefined>(undefined);
  const savedVersionIdRef = useRef<string | null>(null);
  const shownUnsavedRef = useRef<FlowGraph | null>(null);
  // FlowsCanvasInner is not keyed by flowId, so navigating between flows reuses
  // this instance and every ref above with it. Without this, flow B's first load
  // would look like flow A's version moving underneath the editor.
  const seededFlowIdRef = useRef<string | undefined>(undefined);
  // `dirty` is read through a ref rather than declared as a dependency on
  // purpose: keying the effect on it would re-run the whole decision whenever
  // the flag flips, and `flow` can be a version behind at that moment — a
  // save's own setDirty(false) would then reseed the canvas from the stale
  // pre-save query data, undoing the save on screen.
  const dirtyRef = useRef(false);
  const [incomingConflict, setIncomingConflict] = useState<FlowVersionConflict | null>(null);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  const versionId = draftVersionId ?? publishedVersionId;

  const applyGraph = useCallback(
    (graph: FlowGraph, appliedVersionId: string | null) => {
      lastSeededVersionIdRef.current = appliedVersionId;
      savedVersionIdRef.current = appliedVersionId;
      shownUnsavedRef.current = null;

      // Migrate older flows: when an edge was already wired to a Data Mapper's
      // `source` input before the upstream-source feature shipped, the saved
      // node still has `source.kind: 'sample'`. The on-connect auto-flip never
      // ran (it only fires on user-initiated wires), so backfill here. Safe by
      // the same `mappings.length === 0` guard the on-connect path uses.
      // applyUpstreamFlipOnLoad returns the SAME nodes reference when nothing
      // changed. When it DID flip a node's source.kind to 'upstream', the
      // in-memory graph now diverges from what's persisted — mark the canvas
      // dirty so an explicit Save writes the migrated shape. Leaving it clean
      // risked Publish round-tripping the stale pre-migration graph.
      const sourceNodes = graph.nodes as Node[];
      const flippedNodes = applyUpstreamFlipOnLoad(sourceNodes, graph.edges as Edge[]);
      const didFlip = flippedNodes !== sourceNodes;
      setNodes(flippedNodes as Node[]);
      // Persisted graphs are pre-validated by svc (no edges into non-wirable
      // handles), so the load path needs no sanitize — the crash vector is the
      // assistant live-apply snapshot, which IS sanitized.
      setEdges(graph.edges as Edge[]);
      setDirty(didFlip);
      onApplied?.();
      // Keep the mirror honest immediately: the effect that syncs it runs after
      // this commit, and a second seed can be decided before then.
      dirtyRef.current = didFlip;
      setIncomingConflict(null);
    },
    [setNodes, setEdges, setDirty, onApplied],
  );

  const markSaved = useCallback((savedVersionId: string) => {
    lastSeededVersionIdRef.current = savedVersionId;
    savedVersionIdRef.current = savedVersionId;
    shownUnsavedRef.current = null;
    // Saved over the version that it was about.
    setIncomingConflict(null);
  }, []);

  const markShownUnsaved = useCallback((graph: FlowGraph) => {
    shownUnsavedRef.current = graph;
  }, []);

  const adoptIfShown = useCallback(
    (source: FlowVersionSource) => {
      const { draftVersion, publishedVersion } = source as { draftVersion?: FlowVersionDetailDTO | null; publishedVersion?: FlowVersionDetailDTO | null };
      const savedId = (draftVersion ?? publishedVersion)?.flowVersionId;
      const graph = resolveFlowGraph(source);
      // The database does not keep the order of the keys, and hashKey does not look at it.
      if (!savedId || !graph || !shownUnsavedRef.current || hashKey([graph]) !== hashKey([shownUnsavedRef.current])) return false;
      markSaved(savedId);
      return true;
    },
    [markSaved],
  );

  useEffect(() => {
    if (!flow) return;
    const graph = resolveFlowGraph(flow);
    if (!graph) return;

    if (seededFlowIdRef.current !== flowId) {
      // A different flow entirely — start over rather than compare its version
      // against the last one. `dirty` is left alone: it belongs to the page, and
      // resetting the seed pointer already routes this through the first-load
      // branch, which seeds regardless.
      seededFlowIdRef.current = flowId;
      lastSeededVersionIdRef.current = undefined;
      conflictNotifiedVersionIdRef.current = undefined;
      savedVersionIdRef.current = null;
      shownUnsavedRef.current = null;
    }

    const intent = consumeReseedIntent(flowId, versionId);
    const decision = decideVersionSeed({
      incomingVersionId: versionId,
      lastSeededVersionId: lastSeededVersionIdRef.current,
      intent,
      dirty: dirtyRef.current,
      isBaseOfEdits: dirtyRef.current && adoptIfShown(flow),
      conflictNotifiedVersionId: conflictNotifiedVersionIdRef.current,
    });

    if (decision === 'skip' || decision === 'adopt') return;

    if (decision === 'conflict') {
      // Deliberately does NOT advance lastSeededVersionIdRef or
      // savedVersionIdRef: the canvas still shows the older version, and the
      // stale save token is what makes the next save 409 into W9.4's dialog
      // rather than silently overwriting the version we just declined to load.
      conflictNotifiedVersionIdRef.current = versionId;
      setIncomingConflict(describeIncomingVersion(flow, versionId as string));
      return;
    }

    applyGraph(graph, versionId);
  }, [flow, flowId, versionId, applyGraph, adoptIfShown]);

  const keepEditing = useCallback(() => setIncomingConflict(null), []);

  const loadTheirs = useCallback(() => {
    // Their graph is already in the query cache — this needs no refetch, and
    // must not depend on one: a refetch would put the decision back through the
    // effect that just declined to apply it.
    if (!flow) return;
    const graph = resolveFlowGraph(flow);
    if (!graph) return;
    applyGraph(graph, versionId);
  }, [flow, versionId, applyGraph]);

  return { incomingConflict, keepEditing, loadTheirs, savedVersionIdRef, markSaved, markShownUnsaved, adoptIfShown };
}
