import React, { useEffect, useLayoutEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useParams, useSearchParams, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ReactFlow, ReactFlowProvider,
  Background, Controls, MiniMap,
  addEdge, useNodesState, useEdgesState,
  NodeChangeset,
  type Connection, type Edge, type IsValidConnection, type Node, type OnBeforeDelete, type OnConnectEnd, type ReactFlowInstance, type Viewport,
  ConnectionLineType,
} from '@xyflow/react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DangerConfirmDialog, EmptyState, IconButton, LoadFailed, RefreshFailed, RetryBanner, SecondaryButton } from '@/components/ui';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/components/component-node.dto';
import { PermissionENUM, FlowEdgeKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { Flow, FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import { CanvasModeProvider } from '@/canvas/CanvasModeContext';
import { SaveAsTemplateModal } from '@/modals/SaveAsTemplateModal';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import { SaveConflictDialog, type FlowVersionConflict } from './SaveConflictDialog';
import { ProServiceQuoteSubmitModal } from '@/components/proServiceQuote/ProServiceQuoteSubmitModal';
import { AssistantPanel } from '@/modals/AssistantPanel';
import { assistStreamKey, turnBeingSaved } from '@/modals/AssistantPanel/hooks/assistStreamRegistry';
import { ComponentAssistPopover } from '@/modals/ComponentAssistPopover';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAssistantStore } from '@/stores/assistantStore';
import { useCanvasColorMode } from '@/canvas/useCanvasColorMode';
import { useIsNarrowScreen } from '@/hooks/useIsNarrowScreen';
import { useAlertStore } from '@/stores/alertStore';
import { useQueryClient } from '@tanstack/react-query';
import { useFlow, flowQueryKey } from '@/api/flows/useFlow';
import { useUpdateFlow } from '@/api/flows/useUpdateFlow';
import { markReseedIntent } from '@/lib/canvasReseedIntent';
import { resolveFlowGraph, useCanvasVersionSeed, type FlowVersionSource } from './useCanvasVersionSeed';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { ComponentNode } from './nodes/ComponentNode';
import { CanvasRunControlsProvider } from './nodes/CanvasRunControlsContext';
import type { RunStartedOptions } from './nodes/CanvasRunControlsContext';
import { Palette } from './Palette/Palette';
import { useComponentManifests } from '@/hooks/useComponentManifests';
import {
  buildIsValidConnection,
  buildOnDrop,
  DEFAULT_NODE_HEIGHT,
  DEFAULT_NODE_WIDTH,
  explainRejectedConnection,
  findDroppedSameSideHandle,
  findNonOverlappingPosition,
  insertComponentAtPosition,
  layoutCanvasNodes,
  NODE_GAP_X,
  onDragOver,
  sanitizeGraphEdges,
} from './canvasHelpers';
import { countLoopBodyVertices, missingLoopPartners } from './loopHelpers';
import { applyUpstreamFlipOnConnect } from './data-mapper/applyUpstreamFlipOnConnect';
import { applyUpstreamFlipOnLoad } from './data-mapper/applyUpstreamFlipOnLoad';
import { reportError } from '@/lib/reportError';
import { httpStatusOf, invalidSecretRefIdsOf, isRefusal, refusalReasonOf, messageFor } from '@/lib/httpError';
import { useUnsavedWork } from '@/lib/unsavedWork';
import { hasOpenDialog, useHasOpenDialog } from '@/lib/openDialogs';
import { isEditableKeyboardTarget, useCanvasHistory } from './useCanvasHistory';
import { canBeSaved, stepsAreSaved } from '@/canvas/stepsAreSaved';
import { formatValidationError } from '@/lib/saveErrors';
import { stepNames } from '@/lib/stepNames';
import type { ValidationError } from '@kineticflux/shared-dto/validators/types';
import { RunEventsProvider, useRunNodeStatusContext, useRunLogsContext } from './runs/RunEventsContext';
import { applyRunStyledEdges, withoutRunStyle } from './runs/runStyledEdges';
import { LogPanel } from './runs/LogPanel';
import { NodeEditorPanel } from './NodeEditorPanel';
import { RunErrorPill } from './runs/RunErrorPill';
import { DiagnosisBanner } from './DiagnosisBanner';
import { CanvasToolbarPill } from './toolbar/pill/CanvasToolbarPill';
import { withDeclaredOutputs, withMovedFields, type MovedFields } from './flowInterfaceEdges';
import { PublishFailedContext } from './publishFailedContext';
import { ShownVersionContext } from './shownVersionContext';
import { useWebhookSecretCache } from '@/canvas/WebhookSecretCacheContext';
import { WebhookSecretCacheProvider } from '@/canvas/WebhookSecretCacheProvider';
import {
  assignInstances,
  deriveConnectorInstanceTargets,
  groupConnectorInstanceTargetsByVendor,
  type ConnectorInstanceTarget,
} from './connectorInstance/connectorInstanceTargets';
import { computeAutoInheritUpdates, targetKey } from './connectorInstance/computeAutoInheritUpdates';
import { ConnectorInstanceSelectionSection } from './connectorInstance/ConnectorInstanceSelectionSection';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { useCatalog } from '@/api/connectors/useCatalog';
import { DependenciesPane } from './DependenciesPane';
import { IncomingByInputProvider } from './nodes/IncomingByInputContext';
import { TranslatedManifestsProvider } from './nodes/TranslatedManifestsContext';

// Module-scope: prevents xyflow remount on every render
const nodeTypes = { [COMPONENT_NODE_TYPE]: ComponentNode } as const;
const defaultEdgeOptions = { type: 'default' } as const; // bezier (ReactFlow default)
const CANVAS_FIT_VIEW_OPTIONS = {
  padding: { top: '96px', right: '24px', bottom: '56px', left: '56px' },
} as const;

type RightPanel = {
  nodeId: string;
  initialTab?: 'config' | 'advanced' | 'output';
  focusInput?: { name: string; token: number };
} | null;

/**
 * Pass mode="readOnly" to render the canvas without save/run/palette/edit
 * affordances. Used by /platform/flows/:orgId/:flowId for platform-admin
 * support viewing.
 */
function FlowsCanvasInner({ flowId, mode = 'edit' }: { flowId: string; mode?: 'edit' | 'readOnly' }) {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();
  const organizationId = useActiveOrgId() ?? '';
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const currentUserId = useAuthStore((s) => s.user?.userId ?? '');
  const canCreatePlatformTemplate = hasPermission(null, PermissionENUM.TEMPLATE_CREATE_PLATFORM);
  const canSubmitProServiceQuote = hasPermission(organizationId, PermissionENUM.PRO_SERVICE_QUOTE_SUBMIT);

  const canvasColorMode = useCanvasColorMode();
  const isNarrowScreen = useIsNarrowScreen(768);

  // activeFlowRunId is set by the RunButton via setSearchParams on successful run kickoff.
  const [searchParams, setSearchParams] = useSearchParams();
  const activeFlowRunId = searchParams.get('run');

  const qc = useQueryClient();
  const flowQuery = useFlow(organizationId, flowId);
  const { data: flow, isLoading, error } = flowQuery;
  const patch = useUpdateFlow(organizationId, flowId);
  const push = useAlertStore((s) => s.push);

  // Component manifests power validation, the drop handler, and connector-
  // instance target derivation. Declared up here (rather than beside the
  // validation helpers) so the flow-load effect can derive the auto-inherit
  // baseline from a freshly-loaded graph in the same pass it commits the nodes.
  const manifestsQuery = useComponentManifests(organizationId);
  const manifests = manifestsQuery.data;
  const manifestsById = useMemo(
    () => new Map((manifests ?? []).map((m) => [m.componentId, m])),
    [manifests],
  );

  const [nodes, setNodes, onNodesChangeRaw] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChangeRaw] = useEdgesState<Edge>([]);
  const nodesRef = useRef<Node[]>(nodes);
  const edgesRef = useRef<Edge[]>(edges);
  useEffect(() => {
    nodesRef.current = nodes;
    edgesRef.current = edges;
  }, [nodes, edges]);
  const history = useCanvasHistory();
  const clearHistory = history.clear;
  // xyflow removes the edges of a step and then the step, one right after the other: one step to undo.
  const skipNextRemoveHistoryRef = useRef(false);
  // xyflow fires onNodesDelete immediately before onNodesChange(remove) for the same deletion.
  const justPushedDeleteToastRef = useRef(false);
  const handleUndoRef = useRef<() => void>(() => {});
  const [rfInstance, setRfInstance] = useState<ReactFlowInstance<Node, Edge> | null>(null);
  // Derived at render time from the loaded flow — null when flow is not yet
  // loaded (acts as the sentinel). Computed as a memo so the viewport-apply
  // effect below fires whenever flow changes without a set-state-in-effect call.
  const initialViewport = useMemo<Viewport | null>(() => {
    if (!flow) return null;
    const graph = resolveFlowGraph(flow as { draftVersion?: unknown; publishedVersion?: unknown });
    return graph?.viewport ?? null;
  }, [flow]);
  const [dirty, setDirtyState] = useState(false);
  const phoneReadOnly = isNarrowScreen && !dirty;
  const [hasOwnEdits, setHasOwnEdits] = useState(false);
  /** Counts the edits, so that a save knows whether there was one while it was on its way. */
  const editsRef = useRef(0);
  const dismissStepDeletedToast = useCallback(() => {
    const alert = useAlertStore.getState().alerts.find((a) => a.dedupeKey === 'canvas-step-deleted');
    if (alert) useAlertStore.getState().dismiss(alert.id);
  }, []);
  const setDirty = useCallback((isEdited: boolean) => {
    if (isEdited) {
      editsRef.current += 1;
      if (!justPushedDeleteToastRef.current) dismissStepDeletedToast();
    }
    setDirtyState(isEdited);
    setHasOwnEdits(isEdited);
  }, [dismissStepDeletedToast]);
  /** An older flow can be unsaved as soon as it is loaded, which is nobody's work. */
  const setDirtyOnLoad = useCallback((isMigrated: boolean) => {
    setDirty(isMigrated);
    setHasOwnEdits(false);
  }, [setDirty]);
  // svc no longer gives this flow to this person (web-924-05). It is still here because of what they did
  // since the last save, which is their own; nothing can be done with it until the refusal passes.
  useUnsavedWork(hasOwnEdits);
  const isRefusedWithEdits = !!flow && isRefusal(error);

  const canEdit = !isRefusedWithEdits && hasPermission(organizationId, PermissionENUM.FLOW_EDIT);
  const canExecute = !isRefusedWithEdits && hasPermission(organizationId, PermissionENUM.FLOW_EXECUTE);
  const canPublish = !isRefusedWithEdits && hasPermission(organizationId, PermissionENUM.FLOW_PUBLISH);
  const canForceUnlock = !isRefusedWithEdits && hasPermission(organizationId, PermissionENUM.MEMBERSHIP_MANAGE);
  const [rightPanel, setRightPanel] = useState<RightPanel>(null);
  const focusTokenRef = useRef(0);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [proServiceQuoteOpen, setProServiceQuoteOpen] = useState(false);
  const [publishFailedNodes, setPublishFailedNodes] = useState<ReadonlySet<string>>(new Set());
  const [neverRunNodes, setNeverRunNodes] = useState<ReadonlySet<string>>(new Set());
  // Optimistic vertex-id paired with the flowRunId that triggered it. When the
  // per-node play button kicks off a partial run, the click handler stores
  // { flowRunId, vertexId } here so we can paint the building border on the
  // target vertex immediately — without it, fast partial runs can finish
  // before SSE attaches and the intermediate 'building' state never paints.
  // Paired with flowRunId so navigating to a different run drops the seed.
  const [optimisticSeed, setOptimisticSeed] = useState<{ flowRunId: string; vertexId: string } | null>(null);
  const [loopDeletePending, setLoopDeletePending] = useState<{
    /** Whether the user is deleting the Loop, and its LoopEnd goes with it, or the other way round. */
    isLoop: boolean;
    bodyCount: number;
    /** Deletes them all, or nothing. */
    answer: (deletes: boolean) => void;
  } | null>(null);

  const clearPublishFailed = useCallback((nodeId: string) => {
    const without = (prev: ReadonlySet<string>) => {
      if (!prev.has(nodeId)) return prev;
      const next = new Set(prev);
      next.delete(nodeId);
      return next;
    };
    setPublishFailedNodes(without);
    setNeverRunNodes(without);
  }, []);

  const publishFailedCtxValue = useMemo(
    () => ({
      isFailed: (id: string) => publishFailedNodes.has(id),
      neverRuns: (id: string) => neverRunNodes.has(id),
      clear: clearPublishFailed,
    }),
    [publishFailedNodes, neverRunNodes, clearPublishFailed],
  );

  // Version state tracked locally for publish button state
  // `flow` is typed as Flow | undefined (the useFlow query result).
  // All fields exist on the Flow entity — no casts needed.
  const typedFlow: Flow | undefined = flow;
  const draftVersionId = typedFlow?.draftVersionId ?? null;
  const publishedVersionId = typedFlow?.publishedVersionId ?? null;

  // Lock state from server
  const isLocked = typedFlow?.isLocked ?? false;
  const lockedByUserId = typedFlow?.lockedByUserId ?? null;
  const lockedByName = (typedFlow as { lockedByName?: string | null } | undefined)?.lockedByName ?? null;
  const lockedAt = typedFlow?.lockedAt ?? null;
  const isLockedByOther = isLocked && lockedByUserId !== currentUserId;

  // Canvas is read-only if locked by another user, if the editor has no edit permission,
  // or if an explicit 'readOnly' mode was passed (e.g., platform-admin support view).
  const isReadOnly = mode === 'readOnly' || isLockedByOther || !canEdit;
  const effectiveReadOnly = isReadOnly || phoneReadOnly;
  const dialogOpen = useHasOpenDialog();

  const losesEdits = dirty && (isRefusedWithEdits || (canEdit && !isLockedByOther));
  const losesSecrets = useWebhookSecretCache().hasAny;
  useUnsavedChangesGuard(
    losesEdits || losesSecrets,
    losesSecrets ? [losesEdits && t('common:unsavedChanges.confirm'), t('canvas.leaveSecrets')].filter(Boolean).join('\n\n') : undefined,
  );

  // Tell the assistant store which flow is active while this page is mounted
  const setActiveFlow = useAssistantStore((s) => s.setActiveFlow);
  useEffect(() => {
    setActiveFlow(flowId);
    clearHistory();
    return () => setActiveFlow(null);
  }, [flowId, setActiveFlow, clearHistory]);

  // ---------------------------------------------------------------------------
  // Assist seed from org-level assistant (StartBuildCard redirect)
  // When the org Assist navigates here with `state.assistSeedPrompt`, open the
  // panel and prefill the composer. Fires once on mount; clears router state so
  // a page refresh does not re-trigger.
  // ---------------------------------------------------------------------------
  const location = useLocation();
  const seedConsumedRef = useRef(false);
  const openAssistPanel = useAssistantStore((s) => s.open);
  const setPendingSeedPrompt = useAssistantStore((s) => s.setPendingSeedPrompt);
  useEffect(() => {
    if (seedConsumedRef.current) return;
    const state = location.state as Record<string, unknown> | null | undefined;
    const seedPrompt = typeof state?.['assistSeedPrompt'] === 'string' ? state['assistSeedPrompt'] : null;
    if (!seedPrompt) return;
    seedConsumedRef.current = true;
    // Open the panel and hand the build instruction to the Composer via the
    // dedicated `pendingSeedPrompt` field (NOT composerDraft/composerAutoSend —
    // setActiveFlow's flow-change reset would wipe those under StrictMode before
    // the Composer mounts and drains them).
    openAssistPanel('panel');
    setPendingSeedPrompt({ flowId, text: seedPrompt });
    // Clear the router state so a refresh does not re-trigger
    window.history.replaceState({ ...window.history.state, usr: {} }, '');
  // Run only on mount (empty dep array is intentional — we read location.state once)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live-apply assist tool snapshots so per-tool mutations render on the
  // canvas as they happen — but NOT while the user has in-flight edits.
  // Unconditionally calling setNodes/setEdges here would clobber unsaved
  // local edits (and discard an actively-edited node's config) the moment an
  // assistant tool pushed a snapshot. We read `dirty` / `rightPanel` through
  // refs so this effect stays keyed only on the snapshot — a dirty-flag flip
  // must not retroactively apply a stale snapshot.
  const latestFlowSnapshot = useAssistantStore((s) => s.latestFlowSnapshot);
  // Auto-inherit consensus state (see the consensus effect below). Declared
  // here so the flow-load effect can re-arm the baseline on each flow load.
  // `seenTargets` tracks already-observed connector-instance targets so we
  // never re-fill a node the user intentionally cleared; the targets present on
  // first load are the baseline, not "new" additions, so loading a flow whose
  // sibling assignments already agree must NOT auto-fill or dirty the canvas.
  const seenTargets = useRef<Set<string>>(new Set());
  // Set true by the flow-load effect once it has seeded the baseline; gates the
  // consensus effect so first-load targets are never treated as new additions.
  const consensusInitializedRef = useRef(false);
  const liveApplyGateRef = useRef({ dirty, panelOpen: rightPanel !== null });
  useEffect(() => {
    liveApplyGateRef.current = { dirty, panelOpen: rightPanel !== null };
  }, [dirty, rightPanel]);
  // Set by either conflict dialog's "Overwrite their version" action, consumed
  // and cleared by the next handleSave. Null on every ordinary save.
  const overrideVersionIdRef = useRef<string | null>(null);

  // The 409 payload when a save lost a race, or null. Non-null renders the
  // conflict dialog; it never touches the canvas graph.
  const [saveConflict, setSaveConflict] = useState<FlowVersionConflict | null>(null);
  // svc saves for the person whom the assistant works for, so its version has their name.
  const [snapshotAtSave, setSnapshotAtSave] = useState<typeof latestFlowSnapshot>(null);
  const isByAssistant = (conflict: FlowVersionConflict | null) =>
    conflict?.updatedByUserId === currentUserId && latestFlowSnapshot !== null && latestFlowSnapshot !== snapshotAtSave;

  // Owns the graph→canvas seed, the W9.4 save token, and the decision of whether
  // an arriving version is allowed to replace what the user is editing: an
  // intentional reload (Revert, "discard mine") declares itself through
  // markReseedIntent and always applies; anything else that moves the version
  // pointer while dirty raises `incomingConflict` instead of clobbering.
  //
  // The auto-inherit baseline is (re-)seeded by the dedicated effect below,
  // which fires when the loaded targets become derivable (after manifests
  // resolve) and the canvas is still clean — see that effect for why this is
  // resolution-order-independent.
  //
  // ⚠ W9.4 — still DO NOT invalidate/refetch the flow query on a failed save.
  // The seed hook would now decline to apply the other editor's graph over
  // unsaved edits, so this is no longer a data-loss path, but a post-409 refetch
  // buys nothing and replaces the dialog the user is answering with a second one
  // about the same versions. useUpdateFlow invalidates in onSuccess ONLY.
  const onVersionApplied = useCallback(() => {
    clearHistory();
    dismissStepDeletedToast();
  }, [clearHistory, dismissStepDeletedToast]);

  const {
    incomingConflict,
    keepEditing: dismissIncomingConflict,
    loadTheirs,
    savedVersionIdRef,
    markSaved,
    markShownUnsaved,
    adoptIfShown,
  } = useCanvasVersionSeed({
    flowId,
    flow: flow as { draftVersion?: unknown; publishedVersion?: unknown } | undefined,
    draftVersionId,
    publishedVersionId,
    dirty,
    setNodes,
    setEdges,
    setDirty: setDirtyOnLoad,
    // Undo must not go back to before a version of somebody else: the next save would remove it.
    onApplied: onVersionApplied,
  });

  const shownVersion = useCallback(() => savedVersionIdRef.current, [savedVersionIdRef]);

  useEffect(() => {
    if (!latestFlowSnapshot) return;
    // Skip live-apply while the user has unsaved edits or a node editor is open
    // — preserving their in-flight work over the assistant's snapshot.
    if (liveApplyGateRef.current.dirty || liveApplyGateRef.current.panelOpen) return;
    markShownUnsaved(latestFlowSnapshot);
    const snapshotNodes = latestFlowSnapshot.nodes as Node[];
    setNodes(snapshotNodes);
    clearHistory();
    // Sanitize before handing to <ReactFlow>: an assistant snapshot can wire into
    // a non-wirable input (renders no Handle) and crash the canvas on render.
    setEdges(sanitizeGraphEdges(snapshotNodes, manifestsById, latestFlowSnapshot.edges as Edge[]));
  }, [latestFlowSnapshot, manifestsById, setNodes, setEdges, markShownUnsaved, clearHistory]);

  useEffect(() => {
    if (rfInstance && initialViewport) rfInstance.setViewport(initialViewport);
  }, [rfInstance, initialViewport]);

  // Drive the right-side editor panel from xyflow selection state.
  useEffect(() => {
    const selected = nodes.filter((n) => n.selected);
    if (selected.length !== 1) {
      if (rightPanel !== null) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setRightPanel(null);
      }
      return;
    }
    const onlyId = selected[0]!.id;
    if (!rightPanel || rightPanel.nodeId !== onlyId) {
      setRightPanel({ nodeId: onlyId });
    }
  }, [nodes, rightPanel]);

  const onNodesChange: typeof onNodesChangeRaw = (changes) => {
    if (isReadOnly) {
      // Only what looking needs: a selected node opens its panel (web-041-07).
      onNodesChangeRaw(new NodeChangeset(changes.toArray().filter((c) => c.type === 'select' || c.type === 'dimensions')));
      return;
    }
    const list = changes.toArray();
    if (!skipNextRemoveHistoryRef.current && list.some((c) => c.type === 'remove')) {
      history.pushSnapshot(nodesRef.current, edgesRef.current);
      skipNextRemoveHistoryRef.current = true;
      queueMicrotask(() => { skipNextRemoveHistoryRef.current = false; });
    } else if (!history.isDragging()) {
      // Moved with the arrow keys. xyflow reports that as `dragging: false`, like the end of a drag.
      const movedIds = list
        .filter((c): c is Extract<typeof c, { type: 'position' }> => c.type === 'position' && c.position !== undefined && !c.dragging)
        .map((c) => c.id)
        .sort();
      if (movedIds.length > 0) {
        history.recordInputEdit(`move:${movedIds.join(',')}`, nodesRef.current, edgesRef.current);
      }
    }
    onNodesChangeRaw(changes);
    if (list.some(c => c.type !== 'select' && c.type !== 'dimensions')) {
      setDirty(true);
    }
  };

  // A Loop and its LoopEnd are deleted together, after a question. It is asked before anything
  // is deleted: xyflow removes the edges of a node first, and they would be gone after a "no".
  const onBeforeDelete: OnBeforeDelete<Node, Edge> = async (deleted) => {
    if (isReadOnly || hasOpenDialog()) return false;
    const ids = new Set(deleted.nodes.map((n) => n.id));
    const [first, ...others] = missingLoopPartners(ids, nodes);
    if (!first) return true;
    const isLoop = (nodes.find((n) => n.id === first.of)?.data as ComponentNodeData | undefined)?.componentId === 'core.loop';
    const bodyCount = countLoopBodyVertices(isLoop ? first.of : first.id, nodes, edges);
    const isConfirmed = await new Promise<boolean>((answer) => setLoopDeletePending({ isLoop, bodyCount, answer }));
    setLoopDeletePending(null);
    if (!isConfirmed) return false;
    for (const { id } of [first, ...others]) ids.add(id);
    const alsoDeleted = new Set(deleted.edges.map((e) => e.id));
    return {
      nodes: nodes.filter((n) => ids.has(n.id)),
      edges: edges.filter((e) => alsoDeleted.has(e.id) || ids.has(e.source) || ids.has(e.target)),
    };
  };
  const onEdgesChange: typeof onEdgesChangeRaw = (changes) => {
    const list = changes.toArray();
    if (!isReadOnly && !skipNextRemoveHistoryRef.current && list.some((c) => c.type === 'remove')) {
      history.pushSnapshot(nodesRef.current, edgesRef.current);
      skipNextRemoveHistoryRef.current = true;
      queueMicrotask(() => { skipNextRemoveHistoryRef.current = false; });
    }
    onEdgesChangeRaw(changes);
    if (list.some(c => c.type !== 'select')) {
      setDirty(true);
    }
  };
  const onNodesDelete = useCallback(
    (deleted: Node[]) => {
      if (isReadOnly || deleted.length === 0) return;
      justPushedDeleteToastRef.current = true;
      queueMicrotask(() => { justPushedDeleteToastRef.current = false; });
      push({
        variant: 'info',
        title: t('canvas.stepDeleted', { count: deleted.length }),
        ttl: 6000,
        dedupeKey: 'canvas-step-deleted',
        action: {
          label: t('canvas.undo'),
          onClick: () => {
            handleUndoRef.current();
            dismissStepDeletedToast();
          },
        },
      });
    },
    [isReadOnly, push, t, dismissStepDeletedToast],
  );
  const onNodeDragStart = useCallback(() => {
    if (isReadOnly) return;
    history.startDrag(nodesRef.current, edgesRef.current);
  }, [isReadOnly, history]);
  const onNodeDragStop = useCallback(() => {
    if (isReadOnly) return;
    history.endDrag(nodesRef.current, edgesRef.current);
  }, [isReadOnly, history]);
  const onConnect = (params: Connection) => {
    history.pushSnapshot(nodesRef.current, edgesRef.current);
    // Detect if the source handle is an error port to set the edge kind.
    const sourceNode = nodes.find((n) => n.id === params.source);
    const sourceComponentId = (sourceNode?.data as ComponentNodeData)?.componentId ?? '';
    const sourceManifest = manifestsById?.get(sourceComponentId);
    const isFromErrorPort = sourceManifest?.outputs.some(
      (o) => o.name === params.sourceHandle && o.type === 'HANDLE' && 'errorPort' in o && (o as { errorPort?: boolean }).errorPort,
    ) ?? false;
    const edgeWithKind = {
      ...params,
      data: { kind: isFromErrorPort ? FlowEdgeKindENUM.ERROR : FlowEdgeKindENUM.DATA },
    };
    setEdges((eds) => addEdge(edgeWithKind, eds));
    setNodes((nds) => {
      const next = applyUpstreamFlipOnConnect(nds, params);
      return next === nds ? nds : (next as Node[]);
    });
    setDirty(true);
  };

  // Wrapped in useCallback with a full deps array so the Cmd+S keyboard effect
  // (keyed on this callback) always re-binds when the lock state changes. A
  // plain function with a manually-pinned effect deps array captured stale
  // isLockedByOther / lockedByName, sending a doomed PATCH and rendering the
  // wrong lock owner in the error toast.
  // WEB-BUG-003: returns a boolean success signal so the three run buttons
  // (RunButton / TestRunButton / VertexRunButton) can gate the subsequent
  // run mutation on save success — previously every path here resolved
  // `undefined` on both success AND failure, so callers that `await
  // handleSave()` and then ran unconditionally would fire the run against
  // the STALE last-saved graph after a failed save (lock conflict,
  // validation error, network error). Returning `false` on every failure
  // path (including the pre-flight lock check) lets callers do
  // `if (!(await handleSave())) return;`.
  const saveNow = useCallback(async (): Promise<boolean> => {
    if (!rfInstance) return false;
    if (!canBeSaved()) {
      push({ variant: 'error', title: t('canvas.unreadableField') });
      return false;
    }
    // Block save when locked by another user (server will 409 anyway but UX pre-flight)
    if (isLockedByOther) {
      push({
        variant: 'error',
        title: t('canvas.lockedSaveError', {
          who: lockedByName ?? t('canvas.lockedSaveError.unknownUser'),
        }),
      });
      return false;
    }
    try {
      // A step without a version is saved without one: 1 would be a guess, and an update reads it as true.
      const shown = rfInstance.toObject();
      const data = { ...shown, edges: withoutRunStyle(shown.edges) } as FlowGraph;
      const edits = editsRef.current;
      // The override is a consume-and-clear ref rather than a handleSave
      // parameter on purpose: handleSave is passed straight through as
      // `onSave={handleSave}` and `ensureSaved: handleSave`, so any positional
      // parameter could be filled by a caller's argument (a click event, say)
      // and silently become the version token.
      const overrideVersionId = overrideVersionIdRef.current;
      overrideVersionIdRef.current = null;
      // Undefined token (a flow with no version rows yet) omits the field
      // entirely — svc treats absent as "no check".
      const expectedVersionId = overrideVersionId ?? savedVersionIdRef.current ?? undefined;
      const saved = await patch.mutateAsync(expectedVersionId ? { data, expectedVersionId } : { data });
      // Advance the token from the RESPONSE, not a refetch: refetching is what
      // would trip the reseed effect, and this also lets two saves in a row
      // succeed without a round-trip. markSaved also records the new version as
      // the one on screen — it is the graph we just sent — so the invalidation
      // in useUpdateFlow's onSuccess cannot come back looking like someone
      // else's change and interrupt an edit made in the meantime.
      const nextVersionId = (saved as { draftVersionId?: string | null } | undefined)?.draftVersionId;
      if (nextVersionId) markSaved(nextVersionId);
      setSnapshotAtSave(useAssistantStore.getState().latestFlowSnapshot);
      savedEditsRef.current = edits;
      // An edit made in the meantime is not in what was saved.
      if (editsRef.current === edits) {
        setDirty(false);
        stepsAreSaved();
      }
      return true;
    } catch (err) {
      const axErr = err as { response?: { data?: { code?: string; errors?: ValidationError[]; lockedByName?: string | null } } };
      const code = axErr?.response?.data?.code;
      const validationErrors = axErr?.response?.data?.errors;
      const steps = rfInstance.toObject().nodes;
      const refusedSecrets = invalidSecretRefIdsOf(err);
      const stepsWithRefusedSecret = steps.filter(({ data }) => {
        const settings = JSON.stringify(data) ?? '';
        return refusedSecrets.some((id) => settings.includes(id));
      });
      if (code === 'FLOW_LOCKED') {
        push({
          variant: 'error',
          title: t('canvas.lockedSaveError', {
            who: axErr.response?.data?.lockedByName ?? lockedByName ?? t('canvas.lockedSaveError.unknownUser'),
          }),
        });
      } else if (code === 'FLOW_VERSION_STALE') {
        // W9.4 — someone else saved while this user was editing. Open the
        // conflict dialog and touch NOTHING else: nodes/edges stay exactly as
        // the user left them, `dirty` stays true (we never reached setDirty
        // above), the unsaved-changes guard stays armed, and handleSave's
        // `false` return keeps the run buttons from firing against a graph the
        // server rejected. A toast would be wrong here — it is dismissible, and
        // dismissing it would take the only recovery affordance with it.
        setSaveConflict((axErr.response?.data ?? null) as FlowVersionConflict | null);
      } else if (Array.isArray(validationErrors) && validationErrors.length > 0) {
        const nameOf = stepNames(steps, manifests);
        for (const e of validationErrors) {
          push({ variant: 'error', title: formatValidationError(e, t, nameOf) });
        }
      } else if (stepsWithRefusedSecret.length > 0) {
        const nameOf = stepNames(steps, manifests);
        for (const step of stepsWithRefusedSecret) {
          push({ variant: 'error', title: t('saveErrors.secretNotForFlow', { nodeId: nameOf(step.id) }) });
        }
      } else {
        reportError({ id: 'canvas.save', boundary: 'save', error: err, toast: false });
        push({ variant: 'error', title: t('canvas.saveError.generic'), description: refusalReasonOf(err, t) });
      }
      return false;
    }
  }, [rfInstance, isLockedByOther, lockedByName, patch, push, t, markSaved, savedVersionIdRef, manifests, setDirty]);

  // One save at a time: a second one would name the version that the first replaces, and be
  // refused as if somebody else had saved. It waits, and saves only what the first did not.
  const savingRef = useRef<Promise<boolean> | null>(null);
  const savedEditsRef = useRef(-1);
  const saveNowRef = useRef(saveNow);
  useLayoutEffect(() => { saveNowRef.current = saveNow; });
  const handleSave = useCallback(async (): Promise<boolean> => {
    while (savingRef.current) {
      if (!(await savingRef.current)) return false;
      if (savedEditsRef.current === editsRef.current) return true;
    }
    // Stop, or a lost connection: svc may still be saving what the assistant did, over whatever is saved now.
    const assistant = turnBeingSaved(assistStreamKey(organizationId, flowId));
    const saving = assistant
      ? assistant.then(() => {
          const refetched = qc.getQueryData<FlowVersionSource>(flowQueryKey(organizationId, flowId));
          if (refetched) adoptIfShown(refetched);
          return saveNowRef.current();
        })
      : saveNowRef.current();
    savingRef.current = saving;
    try {
      return await saving;
    } finally {
      savingRef.current = null;
    }
  }, [qc, organizationId, flowId, adoptIfShown]);

  // Discard: revert canvas to the last saved server state
  const handleDiscard = useCallback(() => {
    if (!flow) return;
    const graph = resolveFlowGraph(flow as { draftVersion?: unknown; publishedVersion?: unknown });
    if (!graph) return;
    const flippedNodes = applyUpstreamFlipOnLoad(graph.nodes as Node[], graph.edges as Edge[]);
    setNodes(flippedNodes as Node[]);
    setEdges(graph.edges as Edge[]);
    history.clear();
    dismissStepDeletedToast();
    setDirty(false);
  }, [flow, setNodes, setEdges, setDirty, history, dismissStepDeletedToast]);

  // W9.4 — "Discard mine and load theirs" from the SAVE-conflict dialog. One of
  // only two paths that throw away the user's unsaved graph, and only because
  // they explicitly chose it by name. Declaring the intent is what authorizes
  // the reseed the refetch triggers: without it the arriving version is
  // indistinguishable from the silent clobber this dialog exists to prevent.
  // The declaration names the version the 409 reported, so it can authorize
  // loading that version and nothing else.
  // A refetch can have brought that version already, and the canvas declined it:
  // then no new one arrives, so it is loaded from the cache (web-915-01).
  const handleDiscardMineAndReload = useCallback(() => {
    const theirVersionId = saveConflict?.currentVersionId ?? null;
    setSaveConflict(null);
    history.clear();
    setDirty(false);
    const cachedVersionId = draftVersionId ?? publishedVersionId;
    if (cachedVersionId !== savedVersionIdRef.current) loadTheirs();
    if (theirVersionId && theirVersionId !== cachedVersionId) markReseedIntent(flowId, theirVersionId, 'discardMine');
    void qc.invalidateQueries({ queryKey: flowQueryKey(organizationId, flowId) });
  }, [qc, organizationId, flowId, saveConflict, setDirty, draftVersionId, publishedVersionId, savedVersionIdRef, loadTheirs, history]);

  /** The answer to a refused save is one for the same version arriving, too (web-915-02). */
  const closeSaveConflict = () => {
    setSaveConflict(null);
    dismissIncomingConflict();
  };

  const handleUndo = useCallback(() => {
    if (isReadOnly) return;
    const prev = history.undo(nodesRef.current, edgesRef.current);
    if (!prev) return;
    dismissStepDeletedToast();
    setNodes(prev.nodes);
    setEdges(prev.edges);
    setDirty(true);
  }, [isReadOnly, history, dismissStepDeletedToast, setNodes, setEdges, setDirty]);

  const handleRedo = useCallback(() => {
    if (isReadOnly) return;
    const next = history.redo(nodesRef.current, edgesRef.current);
    if (!next) return;
    dismissStepDeletedToast();
    setNodes(next.nodes);
    setEdges(next.edges);
    setDirty(true);
  }, [isReadOnly, history, dismissStepDeletedToast, setNodes, setEdges, setDirty]);

  useEffect(() => {
    handleUndoRef.current = handleUndo;
  }, [handleUndo]);

  // Cmd+S / Ctrl+S to save, Cmd/Ctrl+Z to undo, Cmd/Ctrl+Shift+Z or Ctrl+Y to redo.
  useEffect(() => {
    if (!canEdit || isReadOnly) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        if (!e.repeat) void handleSave();
        return;
      }
      if (hasOpenDialog() || isEditableKeyboardTarget(e.target)) return;
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((key === 'z' && e.shiftKey) || (key === 'y' && e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        handleRedo();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [canEdit, isReadOnly, handleSave, handleUndo, handleRedo]);

  const instanceTargets = useMemo(
    () => deriveConnectorInstanceTargets(nodes, manifestsById, edges),
    [nodes, manifestsById, edges],
  );
  const instanceSections = useMemo(
    () => groupConnectorInstanceTargetsByVendor(instanceTargets),
    [instanceTargets],
  );
  const { data: availableInstances, isLoading: instancesLoading } = useConnectorInstances(organizationId);
  // WEB-QUAL-004: catalog data (per-vendor supportsInCanvasCreate) so the auth
  // panel can gate the in-canvas Create modal from the shared DTO field instead
  // of a hardcoded allowlist. staleTime is 5min in the hook, so this is a cache
  // hit for any session that already visited the Connectors settings page.
  const { data: connectorCatalog } = useCatalog();
  const catalogByVendor = useMemo(
    () => new Map((connectorCatalog ?? []).map((c) => [c.vendor, c])),
    [connectorCatalog],
  );

  const assignInstance = useCallback(
    (targets: ConnectorInstanceTarget[], instanceId: string) => {
      if (isReadOnly || targets.length === 0) return;
      history.pushSnapshot(nodesRef.current, edgesRef.current);
      setNodes((nds) => assignInstances(nds, targets.map((t) => ({ ...t, instanceId }))));
      setDirty(true);
    },
    [isReadOnly, history, setNodes, setDirty],
  );
  const onAssignAllInstance = useCallback(
    (vendor: string, instanceId: string) => assignInstance(instanceTargets.filter((t) => t.vendor === vendor), instanceId),
    [instanceTargets, assignInstance],
  );
  const onAssignVertexInstance = useCallback(
    (vendor: string, nodeId: string, instanceId: string) =>
      assignInstance(instanceTargets.filter((t) => t.nodeId === nodeId && t.vendor === vendor), instanceId),
    [instanceTargets, assignInstance],
  );

  // Manifests may resolve AFTER the flow loads. When that happens the load
  // effect seeded the baseline from an empty manifest map (no targets derivable
  // yet), so re-seed once manifests arrive — but only while the canvas is still
  // clean (no user edits), so we never wipe a seen-set the user has since
  // influenced. This keeps freshly-loaded targets out of the "new addition"
  // bucket regardless of flow/manifest resolution order.
  useEffect(() => {
    if (dirty || nodes.length === 0) return;
    seenTargets.current = new Set(instanceTargets.map(targetKey));
    consensusInitializedRef.current = true;
  // Intentionally keyed ONLY on `instanceTargets` (manifest/target arrival).
  // `dirty` and `nodes.length` are read as point-in-time guards, NOT triggers:
  // adding `dirty` would only schedule no-op re-runs (it early-returns while
  // dirty), and adding `nodes` would re-seed the baseline on every node drag —
  // both wrong. The effect always closes over the render that changed
  // `instanceTargets`, so the guard values it reads are current for that commit.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanceTargets]);

  // Auto-inherit sibling-consensus assignment when a NEW connector-instance
  // target appears. Tracks already-seen targets in a ref so we never re-fill
  // one the user intentionally cleared. See computeAutoInheritUpdates.
  useEffect(() => {
    if (isReadOnly) return;
    // The flow-load effect seeds the baseline (and sets this flag) before the
    // first targets render. Until then, do nothing: first-load targets are the
    // baseline, not new additions, so the canvas must stay clean on open.
    if (!consensusInitializedRef.current) return;
    const { updates, nextSeen } = computeAutoInheritUpdates(
      seenTargets.current,
      instanceTargets,
    );
    seenTargets.current = nextSeen;
    if (updates.length === 0) return;
    setNodes((nds) => assignInstances(nds, updates));
    setDirty(true);
  }, [instanceTargets, isReadOnly, setNodes, setDirty]);

  const isLoaded = flow !== undefined;
  useEffect(() => {
    if (error) {
      // With a flow on the canvas the banner says it, and goes when it is loaded.
      reportError({ id: 'canvas.load', boundary: 'load', error, toast: !isLoaded });
    }
  }, [error, isLoaded]);

  const selectedNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  const isValidConnection: IsValidConnection<Edge> = useMemo(
    () => buildIsValidConnection(nodes, manifestsById, edges),
    [nodes, manifestsById, edges],
  );

  // W6 — connection-rejection feedback. Rejection used to be completely
  // silent (the wire just snapped back), indistinguishable from a broken UI.
  // Only fires when the drag ended ON a handle that refused (isValid ===
  // false); releasing over empty canvas yields isValid === null → no toast.
  const onConnectEnd: OnConnectEnd = useCallback(
    (event, connectionState) => {
      const { fromHandle, toHandle } = connectionState;
      if (!fromHandle) return;
      if (connectionState.isValid === false && toHandle) {
        const rejection = explainRejectedConnection(fromHandle, toHandle, nodes, manifestsById, edges);
        push({
          variant: 'info',
          title: t('connect.rejected.title'),
          description:
            rejection.kind === 'type-mismatch'
              ? t('connect.rejected.typeMismatch', {
                  sourceLabel: rejection.sourceLabel,
                  sourceType: rejection.sourceType,
                  targetLabel: rejection.targetLabel,
                  accepts: rejection.accepts.join(', '),
                })
              : rejection.kind === 'same-side'
                ? t('connect.rejected.sameSide')
                : t('connect.rejected.generic'),
        });
        return;
      }
      if (connectionState.isValid !== true && !toHandle && findDroppedSameSideHandle(event, fromHandle)) {
        push({
          variant: 'info',
          title: t('connect.rejected.title'),
          description: t('connect.rejected.sameSide'),
        });
      }
    },
    [nodes, manifestsById, edges, push, t],
  );
  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) =>
      buildOnDrop({
        rfInstance,
        setNodes,
        setEdges,
        setDirty,
        manifestsById,
        onBeforeInsert: () => history.pushSnapshot(nodesRef.current, edgesRef.current),
      })(e),
    [rfInstance, setNodes, setEdges, setDirty, manifestsById, history],
  );

  // WEB-XUX-004: keyboard/AT-operable equivalent of the drag-and-drop add path
  // — the palette's only prior way to place a component. Approximates "near
  // the center of the visible canvas" (screenToFlowPosition doesn't need the
  // pane's exact pixel size — it converts any screen point using the pane's
  // own transform); a small random jitter keeps repeated adds from stacking
  // exactly on top of each other. Precise placement isn't required — the
  // user can drag the new node afterward.
  const onAddComponentViaPalette = useCallback(
    (componentId: string) => {
      if (!rfInstance) return;
      const basePosition = rfInstance.screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      });
      const size =
        componentId === 'core.loop'
          ? { width: DEFAULT_NODE_WIDTH * 2 + NODE_GAP_X, height: DEFAULT_NODE_HEIGHT }
          : undefined;
      const position = findNonOverlappingPosition(basePosition, rfInstance.getNodes(), size);
      history.pushSnapshot(nodesRef.current, edgesRef.current);
      insertComponentAtPosition(componentId, position, { setNodes, setEdges, setDirty, manifestsById });
    },
    [rfInstance, setNodes, setEdges, setDirty, manifestsById, history],
  );

  const handleTidyUp = useCallback(() => {
    if (isReadOnly || nodesRef.current.length === 0) return;
    history.pushSnapshot(nodesRef.current, edgesRef.current);
    setNodes((nds) => layoutCanvasNodes(nds, edgesRef.current));
    setDirty(true);
    requestAnimationFrame(() => {
      void rfInstance?.fitView(CANVAS_FIT_VIEW_OPTIONS);
    });
  }, [isReadOnly, history, setNodes, setDirty, rfInstance]);

  const isSecretInput = (vertexId: string, name: string): boolean | undefined => {
    const componentId = (nodes.find((n) => n.id === vertexId)?.data as { componentId?: string } | undefined)?.componentId;
    const input = componentId === undefined ? undefined : manifestsById.get(componentId)?.inputs.find((i) => i.name === name);
    return input && (input.type === InputTypeENUM.SECRET || input.type === InputTypeENUM.SECRET_FILE);
  };

  const settingsOf = (vertexId: string) => nodes.find((n) => n.id === vertexId)?.data as Record<string, unknown> | undefined;

  const applyConfigPatchToVertex = useCallback(
    (vertexId: string, applied: Record<string, unknown>) => {
      history.pushSnapshot(nodesRef.current, edgesRef.current);
      setNodes((nds) =>
        nds.map((n) =>
          n.id === vertexId
            ? {
                ...n,
                data: { ...(n.data as Record<string, unknown>), ...applied },
              }
            : n,
        ),
      );
      setDirty(true);
    },
    [history, setNodes, setDirty],
  );

  const writeNodeInput = useCallback(
    (nodeId: string, inputName: string, value: unknown) => {
      if (isReadOnly) return;
      setNodes((nds) =>
        nds.map((n) =>
          n.id === nodeId
            ? { ...n, data: { ...(n.data as Record<string, unknown>), [inputName]: value } }
            : n,
        ),
      );
    },
    [isReadOnly, setNodes],
  );

  // Every edit of a field by the user, on the card and in the side panel: it makes the flow
  // dirty, is kept when a proposal of Assist is applied, and answers a refused publish.
  const onNodeInputChange = useCallback(
    (nodeId: string, inputName: string, value: unknown) => {
      if (isReadOnly) return;
      history.recordInputEdit(`${nodeId}:${inputName}`, nodesRef.current, edgesRef.current);
      writeNodeInput(nodeId, inputName, value);
      setDirty(true);
      const assist = useComponentAssistStore.getState();
      if (assist.openVertexId === nodeId) assist.noteUserEdit(inputName);
      clearPublishFailed(nodeId);
    },
    [isReadOnly, history, writeNodeInput, clearPublishFailed, setDirty],
  );

  // WEB-PERF-004: onRunStarted was an inline arrow recreated on every render;
  // stabilize it so the memoized runControlsValue below doesn't churn.
  const onRunStarted = useCallback(
    (flowRunId: string, opts?: RunStartedOptions) => {
      setOptimisticSeed(
        opts?.seedBuildingVertexId
          ? { flowRunId, vertexId: opts.seedBuildingVertexId }
          : null,
      );
      setSearchParams({ run: flowRunId });
    },
    [setSearchParams],
  );

  // WEB-PERF-004: this object used to be built inline in the
  // CanvasRunControlsProvider value prop, so EVERY render of FlowsCanvasInner
  // (node drag/select/dirty toggle — nodes state lives here) pushed a fresh
  // context value to ComponentNode/VertexRunButton, forcing them to re-render
  // regardless of their own memoization.
  // Single discriminated state so the palette drawer and the auth panel are
  // mutually exclusive — opening one closes the other.
  const [activeSidebar, setActiveSidebar] = useState<'palette' | 'auth' | 'deps' | null>(null);
  const paletteOpen = activeSidebar === 'palette';
  const authPanelOpen = activeSidebar === 'auth';
  const depsPaneOpen = activeSidebar === 'deps';
  const openAuthPanel = useCallback(() => setActiveSidebar('auth'), []);
  const openNodeConnection = useCallback(
    (nodeId: string, inputName: string) => {
      setNodes((nds) =>
        nds.map((n) => (n.id === nodeId ? { ...n, selected: true } : { ...n, selected: false })),
      );
      setRightPanel({
        nodeId,
        initialTab: 'config',
        focusInput: { name: inputName, token: ++focusTokenRef.current },
      });
    },
    [setNodes],
  );
  const toggleAuthPanel = useCallback(
    () => setActiveSidebar((curr) => (curr === 'auth' ? null : 'auth')),
    [],
  );
  const toggleDepsPane = useCallback(
    () => setActiveSidebar((curr) => (curr === 'deps' ? null : 'deps')),
    [],
  );

  const runControlsValue = useMemo(
    () => ({
      flowId,
      activeFlowRunId,
      canExecute,
      dirty,
      ensureSaved: handleSave,
      onRunStarted,
      onNodeInputChange,
      onNodeInputNormalize: writeNodeInput,
      onOpenAuthPanel: openAuthPanel,
      onOpenNodeConnection: openNodeConnection,
    }),
    [flowId, activeFlowRunId, canExecute, dirty, handleSave, onRunStarted, onNodeInputChange, writeNodeInput, openAuthPanel, openNodeConnection],
  );

  const openPanelNode = useMemo(
    () => (rightPanel ? nodes.find((n) => n.id === rightPanel.nodeId) ?? null : null),
    [nodes, rightPanel],
  );
  const openPanelManifest = openPanelNode
    ? manifestsById.get((openPanelNode.data as ComponentNodeData)?.componentId ?? '')
    : undefined;

  const handlePaletteOpenChange = useCallback((open: boolean) => {
    setActiveSidebar(open ? 'palette' : null);
  }, []);

  const handleSelectNodeForPublish = useCallback(
    (nodeId: string) => {
      setNodes((nds) =>
        nds.map((n) => (n.id === nodeId ? { ...n, selected: true } : { ...n, selected: false })),
      );
      setRightPanel({ nodeId, initialTab: 'config' });
      setPublishFailedNodes(new Set([nodeId]));
      if (rfInstance) {
        requestAnimationFrame(() => {
          void rfInstance.fitView({ ...CANVAS_FIT_VIEW_OPTIONS, nodes: [{ id: nodeId }], maxZoom: 1.0, duration: 300 });
        });
      }
    },
    [rfInstance, setNodes],
  );

  const jumpToVertex = useCallback(
    (vid: string) => {
      setNodes((nds) =>
        nds.map((n) => (n.id === vid ? { ...n, selected: true } : { ...n, selected: false })),
      );
      setRightPanel({ nodeId: vid, initialTab: 'output' });
      if (rfInstance) {
        requestAnimationFrame(() => {
          void rfInstance.fitView({ ...CANVAS_FIT_VIEW_OPTIONS, nodes: [{ id: vid }], maxZoom: 1.0, duration: 300 });
        });
      }
    },
    [rfInstance, setNodes],
  );

  // svc makes a template of the published version if there is one, so the modal has to show
  // the fields of that one (web-029-01).
  const templateLacksDraft = !!flow?.publishedVersionId && !!flow.draftVersionId && flow.publishedVersionId !== flow.draftVersionId;
  const flowGraphForTemplate = useMemo(() => {
    if (!flow) return undefined;
    const { draftVersion, publishedVersion } = flow as FlowVersionSource;
    const graph = resolveFlowGraph(flow.publishedVersionId ? { publishedVersion } : { draftVersion });
    if (!graph) return undefined;
    return { nodes: graph.nodes, edges: graph.edges };
  }, [flow]);

  // Manifest-driven: a flow is cost-bearing if any vertex's manifest declares
  // a costContract. This auto-includes future paid apiCall connectors etc
  // without us touching this check again. ALL_MANIFESTS serializes
  // costContract through to web (see runner/src/engine/manifest.ts).
  const hasCostBearing = useMemo(
    () =>
      nodes.some((n) => {
        const componentId = (n.data as { componentId?: unknown })?.componentId;
        if (typeof componentId !== 'string') return false;
        const manifest = manifestsById.get(componentId);
        return manifest?.costContract != null;
      }),
    [nodes, manifestsById],
  );

  // Viewport is not used by the cost estimator, so omit the non-reactive
  // getViewport() call that was firing on every drag event (finding #11).
  const flowDataForEstimate = useMemo(
    () => ({
      nodes,
      edges,
      viewport: { x: 0, y: 0, zoom: 1 } as const,
    }),
    [nodes, edges],
  );

  if (isLoading) return <div className="p-4 text-sm text-muted-foreground">{t('canvas.loading')}</div>;
  // A flow on the canvas, with what was typed since, stays in an outage (web-920-01). One that this
  // person may not see any more, or that is gone, does not, unless there are
  // unsaved changes: the query has no data then (web-924-05).
  if (error && !flow) {
    // A 404 is the ordinary case — a deleted flow, a stale bookmark, or a link
    // to another org's flow (svc scopes every read by :orgId, so a foreign id
    // is simply not found). The QA sweep hit exactly that and got no state at
    // all to read. Name it and give the user a way out instead of the generic
    // "failed to load", which reads like an outage they should retry.
    if (httpStatusOf(error) === 404) {
      return (
        <div className="p-8">
          <EmptyState
            title={t('canvas.notFound.title')}
            description={t('canvas.notFound.body')}
            action={
              <SecondaryButton type="button" onClick={() => void navigate('/flows')}>
                {t('canvas.notFound.backToFlows')}
              </SecondaryButton>
            }
          />
        </div>
      );
    }
    return <div className="p-4"><LoadFailed query={flowQuery} title={t('canvas.failedToLoad')} /></div>;
  }

  return (
    <CanvasModeProvider value={effectiveReadOnly ? 'readOnly' : 'edit'}>
    <ShownVersionContext.Provider value={shownVersion}>
    <div className="h-full w-full flex">
      {!effectiveReadOnly && (
        <Palette
          selectedNodes={selectedNodes}
          manifestsById={manifestsById}
          isOpen={paletteOpen}
          onOpenChange={handlePaletteOpenChange}
          onAddComponent={onAddComponentViaPalette}
        />
      )}
      <RunEventsProvider
        orgId={organizationId}
        flowRunId={activeFlowRunId}
        seedBuildingVertexId={
          // Only honor the seed when its paired flowRunId matches the URL —
          // protects against stale seeds when the user navigates between runs.
          optimisticSeed && optimisticSeed.flowRunId === activeFlowRunId
            ? optimisticSeed.vertexId
            : null
        }
      >
        <TranslatedManifestsProvider>
        <IncomingByInputProvider
          nodes={nodes}
          edges={edges}
          manifests={manifestsById}
        >
        <CanvasRunControlsProvider value={runControlsValue}>
        <div
          className="relative min-w-0 flex-1 overflow-hidden"
          data-testid="flow-canvas-drop"
          onDragOver={!isReadOnly ? onDragOver : undefined}
          onDrop={!isReadOnly ? onDrop : undefined}
        >
          {/* Read-only overlay when locked by another user */}
          {isLockedByOther && (
            <div
              data-testid="locked-overlay"
              className="pointer-events-none absolute inset-0 z-20 flex items-start justify-center bg-background/20 pt-16"
            >
              <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800 shadow">
                {t('canvas.readOnly', { user: lockedByName ?? t('canvas.lockedByUnknown') })}
              </div>
            </div>
          )}

          {((error && !isRefusedWithEdits) || (manifestsQuery.isError && !manifests)) && (
            <div className={cn('absolute left-1/2 z-30 w-max max-w-[90%] -translate-x-1/2 space-y-2 rounded-lg bg-bg shadow', isLockedByOther ? 'top-28' : 'top-16')}>
              {!isRefusedWithEdits && <RefreshFailed query={flowQuery}>{t('canvas.reloadFailed')}</RefreshFailed>}
              {manifestsQuery.isError && !manifests && (
                <RetryBanner query={manifestsQuery}>{t('canvas.componentsFailed', { reason: messageFor(manifestsQuery.error, t) })}</RetryBanner>
              )}
            </div>
          )}

          <PublishFailedContext.Provider value={publishFailedCtxValue}>
            <RunStyledEdges edges={edges}>
              {(styledEdges) => (
                <ReactFlow
                  nodeTypes={nodeTypes}
                  nodes={nodes}
                  edges={styledEdges}
                  defaultEdgeOptions={defaultEdgeOptions}
                  connectionLineType={ConnectionLineType.Bezier}
                  forceColorMode={canvasColorMode}
                  onNodesChange={onNodesChange}
                  onBeforeDelete={onBeforeDelete}
                  onNodesDelete={!effectiveReadOnly ? onNodesDelete : undefined}
                  onNodeDragStart={!effectiveReadOnly ? onNodeDragStart : undefined}
                  onNodeDragStop={!effectiveReadOnly ? onNodeDragStop : undefined}
                  onSelectionDragStart={!effectiveReadOnly ? onNodeDragStart : undefined}
                  onSelectionDragStop={!effectiveReadOnly ? onNodeDragStop : undefined}
                  deleteKeyCode={dialogOpen || effectiveReadOnly ? null : ['Backspace', 'Delete']}
                  onEdgesChange={!effectiveReadOnly ? onEdgesChange : undefined}
                  onConnect={!effectiveReadOnly ? onConnect : undefined}
                  onConnectEnd={!effectiveReadOnly ? onConnectEnd : undefined}
                  isValidConnection={!effectiveReadOnly ? isValidConnection : undefined}
                  nodesDraggable={!effectiveReadOnly}
                  nodesConnectable={!effectiveReadOnly}
                  edgesReconnectable={!effectiveReadOnly}
                  onInit={setRfInstance}
                  minZoom={0.15}
                  maxZoom={2}
                  fitView
                  fitViewOptions={CANVAS_FIT_VIEW_OPTIONS}
                >
                  <Background color="var(--color-border)" />
                  <Controls showInteractive={!phoneReadOnly} fitViewOptions={CANVAS_FIT_VIEW_OPTIONS} />
                  {!phoneReadOnly && <MiniMap nodeColor="var(--color-muted)" maskColor="var(--color-bg)" />}
                </ReactFlow>
              )}
            </RunStyledEdges>
          </PublishFailedContext.Provider>

          {phoneReadOnly ? (
            <div
              data-testid="phone-readonly-notice"
              role="status"
              className="absolute inset-x-3 top-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card-bg/95 px-3 py-2 text-xs text-fg shadow backdrop-blur"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{t('canvas.phoneReadOnly.title')}</p>
                <p className="text-muted-fg">{t('canvas.phoneReadOnly.body')}</p>
              </div>
              <SecondaryButton type="button" onClick={() => void navigate('/flows')}>
                {t('canvas.notFound.backToFlows')}
              </SecondaryButton>
            </div>
          ) : (
          <div
            data-testid="canvas-toolbar-overlay"
            className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-center justify-center gap-2"
          >
            {activeFlowRunId && (
              <div className="pointer-events-auto flex items-center gap-1 empty:hidden">
                <RunErrorPill
                  orgId={organizationId}
                  flowRunId={activeFlowRunId}
                  steps={nodes}
                  manifests={[...manifestsById.values()]}
                  onJumpToVertex={jumpToVertex}
                  onClear={() => setSearchParams((prev) => { prev.delete('run'); return prev; }, { replace: true })}
                />
              </div>
            )}
            {/* AUTODIAG Task 8: "recommend a fix" banner — flow's latest run
                failed AND a recent COMPLETED diagnosis exists. */}
            <div className="pointer-events-auto max-w-full">
              <DiagnosisBanner orgId={organizationId} flowId={flowId} />
            </div>
            <CanvasToolbarPill
              orgId={organizationId}
              flowId={flowId}
              flow={
                flow
                  ? {
                      isActive: (flow as { isActive?: boolean }).isActive ?? true,
                      name: (flow as { name?: string }).name ?? '',
                    }
                  : undefined
              }
              mode={mode}
              dirty={dirty}
              saving={patch.isPending}
              draftVersionId={draftVersionId}
              publishedVersionId={publishedVersionId}
              draftVersionNumber={(flow as { draftVersion?: { versionNumber?: number } } | undefined)?.draftVersion?.versionNumber ?? null}
              publishedVersionNumber={(flow as { publishedVersion?: { versionNumber?: number } } | undefined)?.publishedVersion?.versionNumber ?? null}
              activeFlowRunId={activeFlowRunId}
              onClearRun={() => setSearchParams((prev) => { prev.delete('run'); return prev; }, { replace: true })}
              isReadOnly={isReadOnly}
              isLocked={isLocked}
              lockedByUserId={lockedByUserId}
              lockedByName={lockedByName}
              lockedAt={lockedAt}
              currentUserId={currentUserId}
              canEdit={canEdit}
              canPublish={canPublish}
              canExecute={canExecute}
              canForceUnlock={canForceUnlock}
              canCreatePlatformTemplate={canCreatePlatformTemplate}
              canSubmitProServiceQuote={canSubmitProServiceQuote}
              authSectionsPresent={instanceSections.length > 0}
              authPanelOpen={authPanelOpen}
              onToggleAuth={toggleAuthPanel}
              depsPaneOpen={depsPaneOpen}
              onToggleDeps={toggleDepsPane}
              onSave={handleSave}
              onRunStarted={(flowRunId) => setSearchParams({ run: flowRunId })}
              onPublished={(neverRunIds) => {
                setPublishFailedNodes(new Set());
                setNeverRunNodes(new Set(neverRunIds));
              }}
              onPublishFailed={(ids) => setPublishFailedNodes(new Set(ids))}
              onSelectNode={handleSelectNodeForPublish}
              onUpgraded={() => {
                history.pushSnapshot(nodesRef.current, edgesRef.current);
                setDirty(true);
              }}
              canUndo={history.canUndo}
              canRedo={history.canRedo}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onTidyUp={handleTidyUp}
              canTidyUp={nodes.length > 0}
              onCreateTemplate={() => setSaveTemplateOpen(true)}
              onRequestProServices={() => setProServiceQuoteOpen(true)}
              settingsProps={{
                flowId,
                organizationId,
                canEdit,
                canPublish,
                hasCostBearing,
                flow: {
                  name: flow ? ((flow as { name?: string }).name ?? '') : '',
                  description: flow ? ((flow as { description?: string | null }).description ?? null) : null,
                  icon: flow ? ((flow as { icon?: string | null }).icon ?? null) : null,
                  gradient: flow ? ((flow as { gradient?: string | null }).gradient ?? null) : null,
                  // AUTODIAG Task 8: Flow.autoDiagnoseEnabled/autoDiagnoseCooldownHours are
                  // non-optional on the entity, but `flow` itself may still be undefined
                  // while loading.
                  autoDiagnoseEnabled: flow?.autoDiagnoseEnabled ?? false,
                  autoDiagnoseCooldownHours: flow?.autoDiagnoseCooldownHours ?? 1,
                },
                flowFailureContact: flow
                  ? ((flow as { flowFailureContact?: string | null }).flowFailureContact ?? null)
                  : null,
                draftVersionId,
                publishedVersionId,
                flowDataForEstimate,
                dirty,
                onSave: handleSave,
                onDiscard: handleDiscard,
              }}
            />
          </div>
          )}

          {canCreatePlatformTemplate && (
            <SaveAsTemplateModal
              open={saveTemplateOpen}
              onClose={() => setSaveTemplateOpen(false)}
              flow={{
                flowId: (flow as { flowId?: string })?.flowId,
                // The modal prefills its Description field from this; omitting
                // it left that prefill permanently dead from the canvas.
                description: (flow as { description?: string | null })?.description ?? null,
                organizationId: (flow as { organizationId?: string })?.organizationId ?? organizationId,
                data: flowGraphForTemplate,
                hasUnpublishedChanges: templateLacksDraft,
              }}
            />
          )}

          {canSubmitProServiceQuote && organizationId && (
            <ProServiceQuoteSubmitModal
              open={proServiceQuoteOpen}
              orgId={organizationId}
              flowId={flowId}
              onClose={() => setProServiceQuoteOpen(false)}
              onSubmitted={(quoteId) => {
                setProServiceQuoteOpen(false);
                void navigate(`/quotes/${quoteId}`);
              }}
            />
          )}

          {/* W9.4 — none of these handlers touch nodes/edges except the one the
              user explicitly labels destructive. */}
          <SaveConflictDialog
            conflict={saveConflict}
            byAssistant={isByAssistant(saveConflict)}
            busy={patch.isPending}
            onKeepEditing={closeSaveConflict}
            onOverwrite={() => {
              // Re-send the same graph against the server's current version.
              // Safe to offer: flow_versions is append-only, so their version
              // survives and stays reachable from Version History.
              overrideVersionIdRef.current = saveConflict?.currentVersionId ?? null;
              closeSaveConflict();
              void handleSave();
            }}
            onDiscardMine={handleDiscardMineAndReload}
          />

          {/* Someone else's version arrived on a plain refetch while this user
              had unsaved edits. Same three choices, same non-destructive
              default; the save dialog wins if both somehow apply, since a
              rejected save is the more urgent thing to resolve. */}
          <SaveConflictDialog
            variant="incoming"
            conflict={saveConflict ? null : incomingConflict}
            byAssistant={isByAssistant(incomingConflict)}
            busy={patch.isPending}
            onKeepEditing={dismissIncomingConflict}
            onOverwrite={() => {
              // Save mine on top of theirs now, rather than making the user
              // save, collect a 409, and answer the same question twice.
              overrideVersionIdRef.current = incomingConflict?.currentVersionId ?? null;
              dismissIncomingConflict();
              void handleSave();
            }}
            onDiscardMine={() => {
              history.clear();
              loadTheirs();
            }}
          />

          {activeFlowRunId && (
            <CanvasLogPanel selectedVertexId={rightPanel?.nodeId ?? null} />
          )}
        </div>

        {!phoneReadOnly && rightPanel && openPanelNode && openPanelManifest && (
          <NodeEditorPanelContextWrapper
            key={rightPanel.nodeId}
            orgId={organizationId}
            flowRunId={activeFlowRunId}
            nodeId={rightPanel.nodeId}
            nodeData={(openPanelNode.data as Record<string, unknown>) ?? {}}
            manifest={openPanelManifest}
            edges={edges}
            nodes={nodes}
            manifestsById={manifestsById}
            flowId={flowId}
            initialTab={rightPanel.initialTab}
            focusInput={rightPanel.focusInput}
            onAssignVertex={onAssignVertexInstance}
            onClose={() => {
              setNodes((nds) =>
                nds.map((n) => (n.selected ? { ...n, selected: false } : n)),
              );
              setRightPanel(null);
            }}
            onChange={(inputName, value, moved) => {
              onNodeInputChange(openPanelNode.id, inputName, value);
              if (moved && !isReadOnly) {
                if (inputName === '__outputs') setNodes((nds) => withDeclaredOutputs(nds, value));
                setEdges((eds) => withMovedFields(eds, nodes, openPanelNode.id, inputName, moved));
              }
            }}
            onNormalize={(inputName, value) => {
              // Auto-correction from DropdownInput (value not in option list →
              // reset to the default). Update node data silently — do NOT call
              // setDirty so the user isn't shown "unsaved changes" just because
              // they opened the inspector panel.
              writeNodeInput(openPanelNode.id, inputName, value);
            }}
            readOnly={isReadOnly}
          />
        )}

        </CanvasRunControlsProvider>
        </IncomingByInputProvider>
        </TranslatedManifestsProvider>
      </RunEventsProvider>
      <AssistantPanel canvasDirty={dirty} />
      <ComponentAssistPopover
        orgId={organizationId}
        flowId={flowId}
        onApplyPatch={applyConfigPatchToVertex}
        isSecretInput={isSecretInput}
        settingsOf={settingsOf}
      />
      {instanceSections.length > 0 && authPanelOpen && (
        <aside
          data-testid="auth-panel-aside"
          className="w-80 shrink-0 border-l border-border bg-card-bg flex flex-col overflow-hidden"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-2.5">
            <h3 className="text-sm font-semibold">{t('authPanel.title')}</h3>
            <IconButton
              type="button"
              onClick={toggleAuthPanel}
              aria-label={t('authPanel.close')}
            >
              <X size={14} />
            </IconButton>
          </div>
          <div className="overflow-y-auto p-3 space-y-3">
            {instanceSections.map((section) => {
              // Resolve the canonical vendor display name from any manifest
              // belonging to that vendor (all should agree). Falls back to the
              // component's own heuristic when no manifest is loaded yet.
              const sectionVendorDisplayName = Array.from(manifestsById.values()).find(
                (m) => m.vendor === section.vendor && m.vendorDisplayName,
              )?.vendorDisplayName;
              return (
              <ConnectorInstanceSelectionSection
                key={`ci-${section.vendor}`}
                vendor={section.vendor}
                vendorDisplayName={sectionVendorDisplayName}
                supportsInCanvasCreate={catalogByVendor.get(section.vendor)?.supportsInCanvasCreate}
                vertices={section.vertices}
                availableInstances={(availableInstances ?? []).filter(
                  (i) => i.connectorVendor === section.vendor,
                )}
                instancesLoading={instancesLoading}
                readOnly={isReadOnly}
                onAssignAll={onAssignAllInstance}
                onAssignVertex={onAssignVertexInstance}
              />
            );})}
          </div>
        </aside>
      )}
      {depsPaneOpen && (
        <aside
          data-testid="deps-pane-aside"
          className="w-64 shrink-0 border-l border-border bg-card-bg flex flex-col overflow-y-auto"
        >
          <DependenciesPane orgId={organizationId} flowId={flowId} onClose={toggleDepsPane} />
        </aside>
      )}

      {/* Loop pair delete confirmation dialog (W9 — shared Dialog, not raw <dialog>) */}
      <DangerConfirmDialog
        open={!!loopDeletePending}
        onClose={() => loopDeletePending?.answer(false)}
        onConfirm={() => loopDeletePending?.answer(true)}
        title={t('loop.deleteConfirm.title')}
        description={
          loopDeletePending
            ? (loopDeletePending.bodyCount > 0
                ? t('loop.deleteConfirm.bodyWithVertices', {
                    pairedType: loopDeletePending.isLoop ? t('canvas.loopType.loopEnd') : t('canvas.loopType.loop'),
                    count: loopDeletePending.bodyCount,
                  })
                : t('loop.deleteConfirm.bodyEmpty'))
            : undefined
        }
        confirmLabel={t('loop.deleteConfirm.confirm')}
        cancelLabel={t('loop.deleteConfirm.cancel')}
      />
    </div>
    </ShownVersionContext.Provider>
    </CanvasModeProvider>
  );
}

// ── CanvasLogPanel ───────────────────────────────────────────────────────────
// Thin wrapper so that LogPanel reads logs from RunLogsContext.
function CanvasLogPanel({ selectedVertexId }: { selectedVertexId: string | null }) {
  const { logs } = useRunLogsContext();
  return <LogPanel logs={logs} selectedVertexId={selectedVertexId} />;
}

// ── RunStyledEdges ────────────────────────────────────────────────────────────
// Render-prop wrapper that reads vertexStatus from RunNodeStatusContext and
// overlays per-edge stroke styling reflecting whether each edge carried data
// this run. We use the render-prop shape (vs an Edge wrapper component) so
// the parent doesn't have to forward all ReactFlow props through us.
function RunStyledEdges({ edges, children }: { edges: Edge[]; children: (styledEdges: Edge[]) => React.ReactNode }) {
  const { vertexStatus } = useRunNodeStatusContext();
  const styledEdges = useMemo(() => applyRunStyledEdges(edges, vertexStatus), [edges, vertexStatus]);
  return <>{children(styledEdges)}</>;
}

// ── TestRunButton ─────────────────────────────────────────────────────────────
// Extracted to TestRunButton.tsx — re-exported from there for tree-shaking.

// ── Support components ────────────────────────────────────────────────────────

function NodeEditorPanelContextWrapper(props: {
  orgId: string;
  flowRunId: string | null;
  flowId?: string;
  readOnly?: boolean;
  nodeId: string;
  nodeData: Record<string, unknown>;
  manifest: ComponentManifestDTO;
  edges: ReadonlyArray<Edge>;
  nodes?: ReadonlyArray<Node>;
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
  initialTab?: 'config' | 'advanced' | 'output';
  focusInput?: { name: string; token: number };
  onAssignVertex?: (vendor: string, nodeId: string, connectorInstanceId: string) => void;
  onClose: () => void;
  onChange: (inputName: string, value: unknown, moved?: MovedFields) => void;
  onNormalize?: (inputName: string, value: unknown) => void;
}) {
  const { vertexErrors, vertexOutputSummaries } = useRunNodeStatusContext();
  return (
    <NodeEditorPanel
      {...props}
      sseError={vertexErrors.get(props.nodeId)}
      outputSummary={vertexOutputSummaries.get(props.nodeId)}
      readOnly={props.readOnly}
    />
  );
}

interface FlowsCanvasPageProps {
  /** Override the flow id (useful when embedding without a router param). */
  flowIdOverride?: string;
  /**
   * 'readOnly' hides save/run/palette/edit affordances and disables drag/connect.
   * Defaults to 'edit'. Used by platform-admin FlowReadOnlyPage.
   */
  mode?: 'edit' | 'readOnly';
}

export function FlowsCanvasPage({ flowIdOverride, mode }: FlowsCanvasPageProps = {}) {
  const { t } = useTranslation('canvas');
  const { id } = useParams<{ id: string }>();
  const flowId = flowIdOverride ?? id;
  if (!flowId) return <div role="alert">{t('canvas.missingFlowId')}</div>;
  return (
    <WebhookSecretCacheProvider flowId={flowId}>
      <ReactFlowProvider>
        <FlowsCanvasInner flowId={flowId} mode={mode} />
      </ReactFlowProvider>
    </WebhookSecretCacheProvider>
  );
}
