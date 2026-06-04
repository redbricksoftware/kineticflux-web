import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ReactFlow, ReactFlowProvider,
  Background, Controls, MiniMap,
  addEdge, useNodesState, useEdgesState,
  type Connection, type Edge, type IsValidConnection, type Node, type ReactFlowInstance, type Viewport,
  ConnectionLineType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { BookmarkPlus, Play } from 'lucide-react';
import { SaveButton, SecondaryButton, CancelButton, PrimaryButton, IconButton, DangerConfirmDialog, FormDialog } from '@/components/ui';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/components/component-node.dto';
import { PermissionENUM, FlowEdgeKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type { FlowVersionDetailDTO } from '@kineticflux/shared-dto/runs/flowVersion.entity';
import { CanvasModeProvider } from '@/canvas/CanvasModeContext';
import { SaveAsTemplateModal } from '@/modals/SaveAsTemplateModal';
import { ProServiceQuoteSubmitModal } from '@/components/proServiceQuote/ProServiceQuoteSubmitModal';
import { AssistantPanel } from '@/modals/AssistantPanel';
import { ComponentAssistPopover } from '@/modals/ComponentAssistPopover';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAssistantStore } from '@/stores/assistantStore';
import { useThemeStore } from '@/stores/themeStore';
import { useAlertStore } from '@/stores/alertStore';
import { useFlow } from '@/api/flows/useFlow';
import { useUpdateFlow } from '@/api/flows/useUpdateFlow';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { ComponentNode } from './nodes/ComponentNode';
import { CanvasRunControlsProvider } from './nodes/CanvasRunControlsContext';
import { Palette } from './Palette/Palette';
import { useComponentManifests } from './Palette/useComponentManifests';
import { buildIsValidConnection, buildOnDrop, onDragOver } from './canvasHelpers';
import { findPairedLoopVertex, countLoopBodyVertices } from './loopHelpers';
import { applyUpstreamFlipOnConnect } from './data-mapper/applyUpstreamFlipOnConnect';
import { applyUpstreamFlipOnLoad } from './data-mapper/applyUpstreamFlipOnLoad';
import { reportError } from '@/lib/reportError';
import { normalizeFlowForSave } from './normalizeFlowForSave';
import { formatValidationError } from './saveErrors';
import type { ValidationError } from '@kineticflux/shared-dto/validators/types';
import { RunEventsProvider, useRunEventsContext } from './runs/RunEventsContext';
import { applyRunStyledEdges } from './runs/runStyledEdges';
import { LogPanel } from './runs/LogPanel';
import { NodeEditorPanel } from './NodeEditorPanel';
import { RunErrorPill } from './runs/RunErrorPill';
import { StopButton } from './StopButton';
import { RunButton } from './RunButton';
import { AssistToggleButton } from './toolbar/AssistToggleButton';
import { UpdateComponentsButton } from './toolbar/UpdateComponentsButton';
import { SettingsDrawerTrigger } from './toolbar/SettingsDrawer/SettingsDrawerTrigger';
import { PublishButton } from './PublishButton';
import { PublishFailedContext } from './publishFailedContext';
import { LockToggle } from './LockToggle';
import { WebhookSecretCacheProvider } from './WebhookSecretCacheProvider';
import {
  deriveConnectorInstanceTargets,
  groupConnectorInstanceTargetsByVendor,
} from './connectorInstance/connectorInstanceTargets';
import { computeAutoInheritUpdates } from './connectorInstance/computeAutoInheritUpdates';
import { ConnectorInstanceSelectionSection } from './connectorInstance/ConnectorInstanceSelectionSection';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { DependenciesPane } from './DependenciesPane';
import { IncomingByInputProvider } from './nodes/IncomingByInputContext';

// Module-scope: prevents xyflow remount on every render
const nodeTypes = { [COMPONENT_NODE_TYPE]: ComponentNode } as const;
const defaultEdgeOptions = { type: 'default' } as const; // bezier (ReactFlow default)

type RightPanel = { nodeId: string; initialTab?: 'config' | 'advanced' | 'output' } | null;

/**
 * Resolve the graph data to render in the canvas.
 * After Phase 1 migration, flows return draftVersion with graph data.
 * Falls back to publishedVersion if draftVersion is null (defensive).
 * The 'data' field on Flow no longer exists after the migration.
 */
function resolveFlowGraph(flow: { draftVersion?: unknown; publishedVersion?: unknown }): FlowGraph | null {
  const draftVersion = flow.draftVersion as FlowVersionDetailDTO | null | undefined;
  const publishedVersion = flow.publishedVersion as FlowVersionDetailDTO | null | undefined;
  if (draftVersion?.data) return draftVersion.data;
  if (publishedVersion?.data) return publishedVersion.data;
  return null;
}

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
  const canEdit = hasPermission(organizationId, PermissionENUM.FLOW_EDIT);
  const canExecute = hasPermission(organizationId, PermissionENUM.FLOW_EXECUTE);
  const canPublish = hasPermission(organizationId, PermissionENUM.FLOW_PUBLISH);
  const canForceUnlock = hasPermission(organizationId, PermissionENUM.MEMBERSHIP_MANAGE);
  const canCreatePlatformTemplate = hasPermission(null, PermissionENUM.TEMPLATE_CREATE_PLATFORM);
  const canSubmitProServiceQuote = hasPermission(organizationId, PermissionENUM.PRO_SERVICE_QUOTE_SUBMIT);

  const themePref = useThemeStore((s) => s.pref);
  const rfColorMode = useMemo((): 'light' | 'dark' | 'system' => {
    if (themePref === 'system') return 'system';
    return themePref;
  }, [themePref]);

  // activeFlowRunId is set by the RunButton via setSearchParams on successful run kickoff.
  const [searchParams, setSearchParams] = useSearchParams();
  const activeFlowRunId = searchParams.get('run');

  const { data: flow, isLoading, error } = useFlow(organizationId, flowId);
  const patch = useUpdateFlow(organizationId, flowId);
  const { push } = useAlertStore();

  // Component manifests power validation, the drop handler, and connector-
  // instance target derivation. Declared up here (rather than beside the
  // validation helpers) so the flow-load effect can derive the auto-inherit
  // baseline from a freshly-loaded graph in the same pass it commits the nodes.
  const { data: manifests } = useComponentManifests(organizationId);
  const manifestsById = useMemo(
    () => new Map((manifests ?? []).map((m) => [m.componentId, m])),
    [manifests],
  );

  const [nodes, setNodes, onNodesChangeRaw] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChangeRaw] = useEdgesState<Edge>([]);
  const [rfInstance, setRfInstance] = useState<ReactFlowInstance<Node, Edge> | null>(null);
  const [initialViewport, setInitialViewport] = useState<Viewport | null>(null);
  const [dirty, setDirty] = useState(false);
  const [rightPanel, setRightPanel] = useState<RightPanel>(null);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [proServiceQuoteOpen, setProServiceQuoteOpen] = useState(false);
  const [publishFailedNodes, setPublishFailedNodes] = useState<ReadonlySet<string>>(new Set());
  // Optimistic vertex-id paired with the flowRunId that triggered it. When the
  // per-node play button kicks off a partial run, the click handler stores
  // { flowRunId, vertexId } here so we can paint the building border on the
  // target vertex immediately — without it, fast partial runs can finish
  // before SSE attaches and the intermediate 'building' state never paints.
  // Paired with flowRunId so navigating to a different run drops the seed.
  const [optimisticSeed, setOptimisticSeed] = useState<{ flowRunId: string; vertexId: string } | null>(null);
  const [loopDeletePending, setLoopDeletePending] = useState<{
    nodeId: string;
    pairedId: string;
    bodyCount: number;
  } | null>(null);

  const clearPublishFailed = useCallback((nodeId: string) => {
    setPublishFailedNodes((prev) => {
      if (!prev.has(nodeId)) return prev;
      const next = new Set(prev);
      next.delete(nodeId);
      return next;
    });
  }, []);

  const publishFailedCtxValue = useMemo(
    () => ({
      isFailed: (id: string) => publishFailedNodes.has(id),
      clear: clearPublishFailed,
    }),
    [publishFailedNodes, clearPublishFailed],
  );

  // Version state tracked locally for publish button state
  const draftVersionId = (flow as { draftVersionId?: string | null } | undefined)?.draftVersionId ?? null;
  const publishedVersionId = (flow as { publishedVersionId?: string | null } | undefined)?.publishedVersionId ?? null;

  // Lock state from server
  const isLocked = (flow as { isLocked?: boolean } | undefined)?.isLocked ?? false;
  const lockedByUserId = (flow as { lockedByUserId?: string | null } | undefined)?.lockedByUserId ?? null;
  const lockedAt = (flow as { lockedAt?: Date | null } | undefined)?.lockedAt ?? null;
  const isLockedByOther = isLocked && lockedByUserId !== currentUserId;

  // Canvas is read-only if locked by another user, if the editor has no edit permission,
  // or if an explicit 'readOnly' mode was passed (e.g., platform-admin support view).
  const isReadOnly = mode === 'readOnly' || isLockedByOther || !canEdit;

  useUnsavedChangesGuard(dirty && canEdit && !isLockedByOther);

  // Tell the assistant store which flow is active while this page is mounted
  const setActiveFlow = useAssistantStore((s) => s.setActiveFlow);
  useEffect(() => {
    setActiveFlow(flowId);
    return () => setActiveFlow(null);
  }, [flowId, setActiveFlow]);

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
  // `seenTargetNodeIds` tracks already-observed connector-instance targets so we
  // never re-fill a node the user intentionally cleared; the targets present on
  // first load are the baseline, not "new" additions, so loading a flow whose
  // sibling assignments already agree must NOT auto-fill or dirty the canvas.
  const seenTargetNodeIds = useRef<Set<string>>(new Set());
  // Set true by the flow-load effect once it has seeded the baseline; gates the
  // consensus effect so first-load targets are never treated as new additions.
  const consensusInitializedRef = useRef(false);
  const liveApplyGateRef = useRef({ dirty, panelOpen: rightPanel !== null });
  useEffect(() => {
    liveApplyGateRef.current = { dirty, panelOpen: rightPanel !== null };
  }, [dirty, rightPanel]);
  useEffect(() => {
    if (!latestFlowSnapshot) return;
    // Skip live-apply while the user has unsaved edits or a node editor is open
    // — preserving their in-flight work over the assistant's snapshot.
    if (liveApplyGateRef.current.dirty || liveApplyGateRef.current.panelOpen) return;
    setNodes(latestFlowSnapshot.nodes as Node[]);
    setEdges(latestFlowSnapshot.edges as Edge[]);
  }, [latestFlowSnapshot, setNodes, setEdges]);

  useEffect(() => {
    if (!flow) return;
    // After Phase 1, graph lives in draftVersion (or publishedVersion fallback).
    const graph = resolveFlowGraph(flow as { draftVersion?: unknown; publishedVersion?: unknown });
    if (!graph) return;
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
    setEdges(graph.edges as Edge[]);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    // CLAUDE.md sentinel rule: initialViewport must start null (not the current value)
    // so that cache-hit mounts (flow already in RQ cache) still trigger the apply
    // effect below. Do NOT initialize with a viewport value.
    setInitialViewport(graph.viewport ?? null);
    setDirty(didFlip);
    // The auto-inherit baseline is (re-)seeded by the dedicated effect below,
    // which fires when the loaded targets become derivable (after manifests
    // resolve) and the canvas is still clean — see that effect for why this is
    // resolution-order-independent.
  }, [flow, setNodes, setEdges]);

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
    // Intercept remove changes for Loop/LoopEnd pair vertices — show a
    // confirmation dialog before deleting both nodes together.
    // Enforce the invariant over the WHOLE change set: if ANY remove in the
    // batch targets a Loop or LoopEnd, we intercept (not just single-removal).
    const removeChanges = changes.filter((c) => c.type === 'remove');
    if (removeChanges.length > 0) {
      // Find the first Loop/LoopEnd in the batch that has a paired partner NOT
      // already being deleted in the same batch.
      const deletedIds = new Set(removeChanges.map((c) => (c as { id: string }).id));
      for (const rc of removeChanges) {
        const nodeId = (rc as { id: string }).id;
        const pairedId = findPairedLoopVertex(nodeId, nodes);
        if (pairedId !== null && !deletedIds.has(pairedId)) {
          // At least one loop-pair member will be orphaned. Show the dialog.
          const loopId =
            (nodes.find((n) => n.id === nodeId)?.data as Record<string, unknown>)?.componentId === 'core.loop'
              ? nodeId
              : pairedId;
          const loopEndId = loopId === nodeId ? pairedId : nodeId;
          const bodyCount = countLoopBodyVertices(loopId, loopEndId, nodes, edges);
          setLoopDeletePending({ nodeId, pairedId, bodyCount });
          return; // Don't apply any removes yet — wait for user confirmation.
        }
      }
    }
    onNodesChangeRaw(changes);
    if (changes.some(c => c.type !== 'select' && c.type !== 'dimensions')) {
      setDirty(true);
    }
  };

  const confirmLoopDelete = useCallback(() => {
    if (!loopDeletePending) return;
    const { nodeId, pairedId } = loopDeletePending;
    // Remove both vertices and any edges connected to either.
    setNodes((nds) => nds.filter((n) => n.id !== nodeId && n.id !== pairedId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId && e.source !== pairedId && e.target !== pairedId));
    setDirty(true);
    setLoopDeletePending(null);
  }, [loopDeletePending, setNodes, setEdges]);
  const onEdgesChange: typeof onEdgesChangeRaw = (changes) => {
    onEdgesChangeRaw(changes);
    if (changes.some(c => c.type !== 'select')) {
      setDirty(true);
    }
  };
  const onConnect = (params: Connection) => {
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
  // isLockedByOther / lockedByUserId, sending a doomed PATCH and rendering the
  // wrong lock owner in the error toast.
  const handleSave = useCallback(async () => {
    if (!rfInstance) return;
    // Block save when locked by another user (server will 409 anyway but UX pre-flight)
    if (isLockedByOther) {
      push({
        variant: 'error',
        title: t('canvas.lockedSaveError', {
          who: lockedByUserId ?? t('canvas.lockedSaveError.unknownUser'),
        }),
      });
      return;
    }
    try {
      const rawData = rfInstance.toObject() as FlowGraph;
      const data = normalizeFlowForSave(rawData);
      await patch.mutateAsync({ data });
      setDirty(false);
    } catch (err) {
      const axErr = err as { response?: { data?: { code?: string; errors?: ValidationError[] } } };
      const code = axErr?.response?.data?.code;
      const validationErrors = axErr?.response?.data?.errors;
      if (code === 'FLOW_LOCKED') {
        push({
          variant: 'error',
          title: t('canvas.lockedSaveError', {
            who: lockedByUserId ?? t('canvas.lockedSaveError.unknownUser'),
          }),
        });
      } else if (Array.isArray(validationErrors) && validationErrors.length > 0) {
        for (const e of validationErrors) {
          push({ variant: 'error', title: formatValidationError(e, t) });
        }
      } else {
        reportError({ id: 'canvas.save', boundary: 'save', error: err });
        push({ variant: 'error', title: t('canvas.saveError.generic') });
      }
    }
  }, [rfInstance, isLockedByOther, lockedByUserId, patch, push, t]);

  // Discard: revert canvas to the last saved server state
  const handleDiscard = useCallback(() => {
    if (!flow) return;
    const graph = resolveFlowGraph(flow as { draftVersion?: unknown; publishedVersion?: unknown });
    if (!graph) return;
    const flippedNodes = applyUpstreamFlipOnLoad(graph.nodes as Node[], graph.edges as Edge[]);
    setNodes(flippedNodes as Node[]);
    setEdges(graph.edges as Edge[]);
    setDirty(false);
  }, [flow, setNodes, setEdges]);

  // Cmd+S / Ctrl+S keyboard shortcut to save. Keyed on handleSave so the
  // bound listener always closes over the freshest lock state — handleSave is
  // a useCallback that re-creates when isLockedByOther / lockedByUserId change.
  useEffect(() => {
    if (!canEdit || isReadOnly) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        void handleSave();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [canEdit, isReadOnly, handleSave]);

  const instanceTargets = useMemo(
    () => deriveConnectorInstanceTargets(nodes, manifestsById),
    [nodes, manifestsById],
  );
  const instanceSections = useMemo(
    () => groupConnectorInstanceTargetsByVendor(instanceTargets),
    [instanceTargets],
  );
  const { data: availableInstances, isLoading: instancesLoading } = useConnectorInstances(organizationId);

  const onAssignAllInstance = useCallback(
    (vendor: string, connectorInstanceId: string) => {
      if (isReadOnly) return;
      const targets = instanceTargets.filter((t) => t.vendor === vendor);
      if (targets.length === 0) return;
      const inputName = targets[0]!.inputName;
      const targetNodeIds = new Set(targets.map((t) => t.nodeId));
      setNodes((nds) =>
        nds.map((n) =>
          targetNodeIds.has(n.id)
            ? {
                ...n,
                data: { ...(n.data as Record<string, unknown>), [inputName]: connectorInstanceId },
              }
            : n,
        ),
      );
      setDirty(true);
    },
    [instanceTargets, isReadOnly, setNodes, setDirty],
  );

  const onAssignVertexInstance = useCallback(
    (vendor: string, nodeId: string, connectorInstanceId: string) => {
      if (isReadOnly) return;
      const target = instanceTargets.find((t) => t.nodeId === nodeId && t.vendor === vendor);
      if (!target) return;
      setNodes((nds) =>
        nds.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                data: { ...(n.data as Record<string, unknown>), [target.inputName]: connectorInstanceId },
              }
            : n,
        ),
      );
      setDirty(true);
    },
    [instanceTargets, isReadOnly, setNodes, setDirty],
  );

  // Manifests may resolve AFTER the flow loads. When that happens the load
  // effect seeded the baseline from an empty manifest map (no targets derivable
  // yet), so re-seed once manifests arrive — but only while the canvas is still
  // clean (no user edits), so we never wipe a seen-set the user has since
  // influenced. This keeps freshly-loaded targets out of the "new addition"
  // bucket regardless of flow/manifest resolution order.
  useEffect(() => {
    if (dirty || nodes.length === 0) return;
    const seeded = new Set<string>();
    for (const t of instanceTargets) seeded.add(t.nodeId);
    seenTargetNodeIds.current = seeded;
    consensusInitializedRef.current = true;
  // Intentionally NOT depending on `dirty`: this must run on manifest/target
  // arrival, and the `dirty` check is a point-in-time guard, not a trigger.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanceTargets]);

  // Auto-inherit sibling-consensus assignment when a NEW connector-instance
  // target appears. Tracks already-seen nodeIds in a ref so we never re-fill
  // a node the user intentionally cleared. See computeAutoInheritUpdates.
  useEffect(() => {
    if (isReadOnly) return;
    // The flow-load effect seeds the baseline (and sets this flag) before the
    // first targets render. Until then, do nothing: first-load targets are the
    // baseline, not new additions, so the canvas must stay clean on open.
    if (!consensusInitializedRef.current) return;
    const { updates, nextSeen } = computeAutoInheritUpdates(
      seenTargetNodeIds.current,
      instanceTargets,
    );
    seenTargetNodeIds.current = nextSeen;
    if (updates.length === 0) return;
    setNodes((nds) =>
      nds.map((n) => {
        const u = updates.find((x) => x.nodeId === n.id);
        if (!u) return n;
        return {
          ...n,
          data: { ...(n.data as Record<string, unknown>), [u.inputName]: u.instanceId },
        };
      }),
    );
    setDirty(true);
  }, [instanceTargets, isReadOnly, setNodes, setDirty]);

  useEffect(() => {
    if (error) {
      reportError({ id: 'canvas.load', boundary: 'load', error });
    }
  }, [error]);

  const selectedNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  const isValidConnection: IsValidConnection<Edge> = useMemo(
    () => buildIsValidConnection(nodes, manifestsById, edges),
    [nodes, manifestsById, edges],
  );
  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) =>
      buildOnDrop({ rfInstance, setNodes, setEdges, setDirty, manifestsById })(e),
    [rfInstance, setNodes, setEdges, setDirty, manifestsById],
  );

  const applyConfigPatchToVertex = useCallback(
    (vertexId: string, applied: Record<string, unknown>) => {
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
    [setNodes],
  );

  // Route in-canvas inline edits (ComponentNode.setInputValue) through the
  // same dirty-tracking path as all other canvas mutations (finding #1).
  const onNodeInputChange = useCallback(
    (nodeId: string, inputName: string, value: unknown) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === nodeId
            ? { ...n, data: { ...(n.data as Record<string, unknown>), [inputName]: value } }
            : n,
        ),
      );
      setDirty(true);
    },
    [setNodes],
  );

  const openPanelNode = useMemo(
    () => (rightPanel ? nodes.find((n) => n.id === rightPanel.nodeId) ?? null : null),
    [nodes, rightPanel],
  );
  const openPanelManifest = openPanelNode
    ? manifestsById.get((openPanelNode.data as ComponentNodeData)?.componentId ?? '')
    : undefined;

  // Single discriminated state so the palette drawer and the auth panel are
  // mutually exclusive — opening one closes the other.
  const [activeSidebar, setActiveSidebar] = useState<'palette' | 'auth' | 'deps' | null>(null);
  const paletteOpen = activeSidebar === 'palette';
  const authPanelOpen = activeSidebar === 'auth';
  const depsPaneOpen = activeSidebar === 'deps';
  const handlePaletteOpenChange = useCallback((open: boolean) => {
    setActiveSidebar(open ? 'palette' : null);
  }, []);
  const toggleAuthPanel = useCallback(
    () => setActiveSidebar((curr) => (curr === 'auth' ? null : 'auth')),
    [],
  );
  const toggleDepsPane = useCallback(
    () => setActiveSidebar((curr) => (curr === 'deps' ? null : 'deps')),
    [],
  );

  const jumpToVertex = useCallback(
    (vid: string) => {
      if (rfInstance) {
        rfInstance.fitView({ nodes: [{ id: vid }], duration: 300 });
      }
      setNodes((nds) =>
        nds.map((n) => (n.id === vid ? { ...n, selected: true } : { ...n, selected: false })),
      );
      setRightPanel({ nodeId: vid, initialTab: 'output' });
    },
    [rfInstance, setNodes],
  );

  // Resolve canvas graph data for SaveAsTemplateModal (pre-versioning compatibility)
  const flowGraphForTemplate = useMemo(() => {
    if (!flow) return undefined;
    const graph = resolveFlowGraph(flow as { draftVersion?: unknown; publishedVersion?: unknown });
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
  if (error) {
    return <div className="p-4 text-sm text-muted-foreground">{t('canvas.failedToLoad')}</div>;
  }

  return (
    <CanvasModeProvider value={isReadOnly ? 'readOnly' : 'edit'}>
    <div className="h-full w-full flex">
      {!isReadOnly && (
        <Palette
          selectedNodes={selectedNodes}
          manifestsById={manifestsById}
          authSectionsPresent={instanceSections.length > 0}
          authPanelOpen={authPanelOpen}
          onToggleAuth={toggleAuthPanel}
          isOpen={paletteOpen}
          onOpenChange={handlePaletteOpenChange}
        />
      )}
      {instanceSections.length > 0 && authPanelOpen && (
        <aside className="w-80 shrink-0 border-r border-border bg-card-bg flex flex-col overflow-hidden">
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
        <IncomingByInputProvider
          nodes={nodes}
          edges={edges}
          manifests={manifestsById}
        >
        <CanvasRunControlsProvider
          value={{
            flowId,
            activeFlowRunId,
            canExecute,
            dirty,
            ensureSaved: handleSave,
            onRunStarted: (flowRunId, opts) => {
              setOptimisticSeed(
                opts?.seedBuildingVertexId
                  ? { flowRunId, vertexId: opts.seedBuildingVertexId }
                  : null,
              );
              setSearchParams({ run: flowRunId });
            },
            onNodeInputChange,
          }}
        >
        {/* Clear the ?run= param once the run reaches terminal status (finding #3) */}
        <RunParamClearer activeFlowRunId={activeFlowRunId} setSearchParams={setSearchParams} />
        <div
          className="flex-1 relative"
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
                {t('canvas.readOnly', { user: lockedByUserId ?? t('canvas.lockedByUnknown') })}
              </div>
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
                  colorMode={rfColorMode}
                  onNodesChange={!isReadOnly ? onNodesChange : undefined}
                  onEdgesChange={!isReadOnly ? onEdgesChange : undefined}
                  onConnect={!isReadOnly ? onConnect : undefined}
                  isValidConnection={!isReadOnly ? isValidConnection : undefined}
                  nodesDraggable={!isReadOnly}
                  nodesConnectable={!isReadOnly}
                  edgesReconnectable={!isReadOnly}
                  onInit={setRfInstance}
                  fitView
                >
                  <Background color="var(--color-border)" />
                  <Controls />
                  <MiniMap nodeColor="var(--color-muted)" maskColor="var(--color-bg)" />
                </ReactFlow>
              )}
            </RunStyledEdges>
          </PublishFailedContext.Provider>

          <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
            {activeFlowRunId && (
              <RunErrorPill
                orgId={organizationId}
                flowRunId={activeFlowRunId}
                onJumpToVertex={jumpToVertex}
              />
            )}

            {/* Lock toggle — always visible when user has any edit access or is org admin */}
            {flow && (canEdit || canForceUnlock) && (
              <LockToggle
                orgId={organizationId}
                flowId={flowId}
                isLocked={isLocked}
                lockedByUserId={lockedByUserId}
                lockedAt={lockedAt}
                currentUserId={currentUserId}
                canForceUnlock={canForceUnlock}
                canEdit={canEdit}
              />
            )}

            {/* Publish button + dirty indicator */}
            {canPublish && (
              <PublishButton
                orgId={organizationId}
                flowId={flowId}
                dirty={dirty}
                draftVersionId={draftVersionId}
                publishedVersionId={publishedVersionId}
                canPublish={canPublish}
                onPublished={() => setPublishFailedNodes(new Set())}
                onPublishFailed={(ids) => setPublishFailedNodes(new Set(ids))}
              />
            )}

            {/* Test Run button — hidden in read-only mode */}
            {!isReadOnly && flow && (
              <TestRunButton
                flow={{ flowId, isActive: (flow as { isActive?: boolean }).isActive ?? true }}
                orgId={organizationId}
                canExecute={canExecute}
                canEdit={canEdit}
                dirty={dirty}
                onSave={handleSave}
                onStarted={(flowRunId) => setSearchParams({ run: flowRunId })}
              />
            )}

            {/* Run (prod) button — hidden in read-only mode */}
            {!isReadOnly && canEdit && flow && (
              <RunButton
                flow={{ flowId, isActive: (flow as { isActive?: boolean }).isActive ?? true }}
                orgId={organizationId}
                canExecute={canExecute}
                dirty={dirty}
                publishedVersionId={publishedVersionId}
                onSave={handleSave}
                onStarted={(flowRunId) => setSearchParams({ run: flowRunId })}
              />
            )}

            {/* Save button — only when editable and not read-only */}
            {canEdit && !isReadOnly && (
              <SaveButton
                type="button"
                onClick={() => void handleSave()}
                disabled={!dirty || patch.isPending}
                data-testid="save-button"
              >
                {patch.isPending ? t('run.toHere.saving') : dirty ? t('modal.save') : t('dataMapper.saved')}
              </SaveButton>
            )}

            {flow && (
              <SettingsDrawerTrigger
                flowId={flowId}
                organizationId={organizationId}
                canEdit={canEdit}
                canPublish={canPublish}
                hasCostBearing={hasCostBearing}
                flow={{
                  name: (flow as { name?: string }).name ?? '',
                  description: (flow as { description?: string | null }).description ?? null,
                  icon: (flow as { icon?: string | null }).icon ?? null,
                  gradient: (flow as { gradient?: string | null }).gradient ?? null,
                }}
                flowFailureContact={(flow as { flowFailureContact?: string | null }).flowFailureContact ?? null}
                draftVersionId={draftVersionId}
                publishedVersionId={publishedVersionId}
                flowDataForEstimate={flowDataForEstimate}
                dirty={dirty}
                onSave={handleSave}
                onDiscard={handleDiscard}
              />
            )}
            {canCreatePlatformTemplate && flow && (
              <IconButton
                type="button"
                title={t('canvas.createTemplate')}
                aria-label={t('canvas.createTemplate')}
                data-testid="create-template-button"
                onClick={() => setSaveTemplateOpen(true)}
              >
                <BookmarkPlus className="h-4 w-4" />
              </IconButton>
            )}
            {canSubmitProServiceQuote && organizationId && (
              <SecondaryButton
                type="button"
                title={t('canvas.requestProServices')}
                aria-label={t('canvas.requestProServices')}
                data-testid="request-pro-services-button"
                onClick={() => setProServiceQuoteOpen(true)}
              >
                {t('canvas.requestProServices')}
              </SecondaryButton>
            )}
            <UpdateComponentsButton onUpgraded={() => setDirty(true)} />
            <AssistToggleButton />
            {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed toggle pill; no intent toggle variant exists */}
            <button
              type="button"
              data-testid="deps-pane-toggle"
              aria-label={t('canvas.dependencies')}
              title={t('canvas.dependencies')}
              onClick={toggleDepsPane}
              className="rounded-md border border-border bg-background px-2 py-1.5 text-sm font-medium text-foreground hover:bg-accent aria-pressed:bg-accent"
              aria-pressed={depsPaneOpen}
            >
              {t('canvas.dependencies')}
            </button>
          </div>

          {canCreatePlatformTemplate && (
            <SaveAsTemplateModal
              open={saveTemplateOpen}
              onClose={() => setSaveTemplateOpen(false)}
              flow={{
                flowId: (flow as { flowId?: string })?.flowId,
                organizationId: (flow as { organizationId?: string })?.organizationId ?? organizationId,
                data: flowGraphForTemplate,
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

          <StopButton activeFlowRunId={activeFlowRunId} orgId={organizationId} />
          {activeFlowRunId && (
            <CanvasLogPanel selectedVertexId={rightPanel?.nodeId ?? null} />
          )}
        </div>

        {rightPanel && openPanelNode && openPanelManifest && (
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
            onClose={() => {
              setNodes((nds) =>
                nds.map((n) => (n.selected ? { ...n, selected: false } : n)),
              );
              setRightPanel(null);
            }}
            onChange={(inputName, value) => {
              setNodes((nds) =>
                nds.map((n) =>
                  n.id === openPanelNode.id
                    ? { ...n, data: { ...(n.data as Record<string, unknown>), [inputName]: value } }
                    : n,
                ),
              );
              setDirty(true);
            }}
            onNormalize={(inputName, value) => {
              // Auto-correction from DropdownInput (value not in option list →
              // reset to first option). Update node data silently — do NOT call
              // setDirty so the user isn't shown "unsaved changes" just because
              // they opened the inspector panel.
              setNodes((nds) =>
                nds.map((n) =>
                  n.id === openPanelNode.id
                    ? { ...n, data: { ...(n.data as Record<string, unknown>), [inputName]: value } }
                    : n,
                ),
              );
            }}
            readOnly={isReadOnly}
          />
        )}

        </CanvasRunControlsProvider>
        </IncomingByInputProvider>
      </RunEventsProvider>
      <AssistantPanel />
      <ComponentAssistPopover
        orgId={organizationId}
        flowId={flowId}
        onApplyPatch={applyConfigPatchToVertex}
      />
      {depsPaneOpen && (
        <aside
          data-testid="deps-pane-aside"
          className="w-64 shrink-0 border-l border-border bg-card-bg flex flex-col overflow-y-auto"
        >
          <DependenciesPane orgId={organizationId} flowId={flowId} />
        </aside>
      )}

      {/* Loop pair delete confirmation dialog (W9 — shared Dialog, not raw <dialog>) */}
      <DangerConfirmDialog
        open={!!loopDeletePending}
        onClose={() => setLoopDeletePending(null)}
        onConfirm={confirmLoopDelete}
        title={t('loop.deleteConfirm.title')}
        description={
          loopDeletePending
            ? (loopDeletePending.bodyCount > 0
                ? t('loop.deleteConfirm.bodyWithVertices', {
                    pairedType:
                      (nodes.find((n) => n.id === loopDeletePending.nodeId)?.data as Record<string, unknown>)?.componentId === 'core.loop'
                        ? t('canvas.loopType.loopEnd')
                        : t('canvas.loopType.loop'),
                    count: loopDeletePending.bodyCount,
                  })
                : t('loop.deleteConfirm.bodyEmpty'))
            : undefined
        }
        confirmLabel={t('loop.deleteConfirm.confirm')}
        cancelLabel={t('loop.deleteConfirm.cancel')}
      />
    </div>
    </CanvasModeProvider>
  );
}

// ── CanvasLogPanel ───────────────────────────────────────────────────────────
// Thin wrapper so that LogPanel reads logs from the RunEventsContext.
function CanvasLogPanel({ selectedVertexId }: { selectedVertexId: string | null }) {
  const { logs } = useRunEventsContext();
  return <LogPanel logs={logs} selectedVertexId={selectedVertexId} />;
}

// ── RunParamClearer ──────────────────────────────────────────────────────────
// Clears the ?run= search param once a run reaches a terminal status so that
// stale completed-run affordances don't persist (finding #3).
// Must be rendered INSIDE RunEventsProvider so it can read runStatus from context.
const TERMINAL_RUN_STATUSES: ReadonlySet<string> = new Set([
  'succeeded', 'failed', 'cancelled', 'timed_out',
]);
function RunParamClearer({
  activeFlowRunId,
  setSearchParams,
}: {
  activeFlowRunId: string | null;
  setSearchParams: ReturnType<typeof useSearchParams>[1];
}) {
  const { runStatus } = useRunEventsContext();
  useEffect(() => {
    if (!activeFlowRunId) return;
    if (!TERMINAL_RUN_STATUSES.has(runStatus)) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('run');
      return next;
    }, { replace: true });
  }, [runStatus, activeFlowRunId, setSearchParams]);
  return null;
}

// ── RunStyledEdges ────────────────────────────────────────────────────────────
// Render-prop wrapper that reads vertexStatus from RunEventsContext and
// overlays per-edge stroke styling reflecting whether each edge carried data
// this run. We use the render-prop shape (vs an Edge wrapper component) so
// the parent doesn't have to forward all ReactFlow props through us.
function RunStyledEdges({ edges, children }: { edges: Edge[]; children: (styledEdges: Edge[]) => React.ReactNode }) {
  const { vertexStatus } = useRunEventsContext();
  const styledEdges = useMemo(() => applyRunStyledEdges(edges, vertexStatus), [edges, vertexStatus]);
  return <>{children(styledEdges)}</>;
}

// ── TestRunButton ─────────────────────────────────────────────────────────────

interface TestRunButtonProps {
  flow: { flowId: string; isActive: boolean };
  orgId: string;
  canExecute: boolean;
  canEdit: boolean;
  dirty: boolean;
  onSave?: () => Promise<void>;
  onStarted: (flowRunId: string) => void;
}

function TestRunButton({ flow, orgId, canExecute, canEdit, dirty, onSave, onStarted }: TestRunButtonProps) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunEventsContext();
  const mutation = useRunFlow(orgId, flow.flowId);
  const [dialogOpen, setDialogOpen] = useState(false);

  const isInFlight = runStatus === 'running';
  // Test run requires FLOW_EXECUTE AND FLOW_EDIT per spec §4.10
  const canTestRun = canExecute && canEdit;

  const disabled = !flow.isActive || !canTestRun || isInFlight || mutation.isPending;

  let title: string | undefined;
  if (!flow.isActive) title = t('canvas.testRun.disabled.inactive');
  else if (!canTestRun) title = t('canvas.testRun.disabled.noPermission');
  else if (isInFlight) title = t('canvas.testRun.disabled.inFlight');
  else title = t('canvas.testRun.tooltip');

  async function executeTestRun(): Promise<void> {
    const result = await mutation.mutateAsync({ inputs: {}, mode: 'test' });
    onStarted(result.flowRunId);
  }

  async function handleClick(): Promise<void> {
    if (dirty) {
      setDialogOpen(true);
    } else {
      await executeTestRun();
    }
  }

  return (
    <>
      <SecondaryButton
        type="button"
        data-testid="test-run-button"
        disabled={disabled}
        title={title}
        onClick={() => void handleClick()}
      >
        <Play size={12} /> {t('canvas.testRun')}
      </SecondaryButton>

      {/* W9 — shared FormDialog instead of raw <dialog open> */}
      <FormDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={t('canvas.testRun.unsavedTitle')}
        description={t('canvas.testRun.unsavedBody')}
        size="sm"
        footer={
          <>
            <CancelButton type="button" onClick={() => setDialogOpen(false)}>
              {t('canvas.testRun.cancel')}
            </CancelButton>
            <SecondaryButton
              type="button"
              onClick={() => { setDialogOpen(false); void executeTestRun(); }}
            >
              {t('canvas.testRun.testLastSave')}
            </SecondaryButton>
            <PrimaryButton
              type="button"
              onClick={async () => {
                setDialogOpen(false);
                if (onSave) await onSave();
                await executeTestRun();
              }}
            >
              {t('canvas.testRun.saveAndRun')}
            </PrimaryButton>
          </>
        }
      >
        <span />
      </FormDialog>
    </>
  );
}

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
  onClose: () => void;
  onChange: (inputName: string, value: unknown) => void;
  onNormalize?: (inputName: string, value: unknown) => void;
}) {
  const { vertexErrors, vertexOutputSummaries } = useRunEventsContext();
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
    <WebhookSecretCacheProvider>
      <ReactFlowProvider>
        <FlowsCanvasInner flowId={flowId} mode={mode} />
      </ReactFlowProvider>
    </WebhookSecretCacheProvider>
  );
}
