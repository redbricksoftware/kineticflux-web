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
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import type { FlowVersionDetailDTO } from '@kineticflux/shared-dto/dist/runs/flowVersion.entity';
import { SaveAsTemplateModal } from '@/modals/SaveAsTemplateModal';
import { ProServiceQuoteSubmitModal } from '@/components/proServiceQuote/ProServiceQuoteSubmitModal';
import { AssistantPanel } from '@/modals/AssistantPanel';
import { ComponentAssistPopover } from '@/modals/ComponentAssistPopover';
import { useAuthStore } from '@/auth/authStore';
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
import { applyUpstreamFlipOnConnect } from './data-mapper/applyUpstreamFlipOnConnect';
import { applyUpstreamFlipOnLoad } from './data-mapper/applyUpstreamFlipOnLoad';
import { reportError } from '@/lib/reportError';
import { normalizeFlowForSave } from './normalizeFlowForSave';
import { RunEventsProvider, useRunEventsContext } from './runs/RunEventsContext';
import { applyRunStyledEdges } from './runs/runStyledEdges';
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
import { WebhookSecretCacheProvider } from './WebhookSecretCacheContext';
import {
  assignNodeToAuthProfile,
  areAuthProfilesEqual,
  deriveAuthNodeTargets,
  getConnectorAuthInputs,
  getAssignedProfile,
  normalizeAuthProfiles,
  removeSplitAuthProfile,
  renameAuthProfile,
  splitAuthProfile,
  updateAuthProfileField,
  type FlowConnectorAuthProfile,
} from './authentication/authProfiles';
import {
  deriveConnectorInstanceTargets,
  groupConnectorInstanceTargetsByVendor,
} from './authentication/connectorInstanceTargets';
import { AuthenticationPanel } from './authentication/AuthenticationPanel';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { hasUnconfiguredAuth } from './authentication/hasUnconfiguredAuth';

// Module-scope: prevents xyflow remount on every render
const nodeTypes = { [COMPONENT_NODE_TYPE]: ComponentNode } as const;
const defaultEdgeOptions = { type: 'default' } as const; // bezier (ReactFlow default)

type RightPanel = { nodeId: string; initialTab?: 'config' | 'advanced' | 'output' } | null;
type FlowGraphWithAuth = FlowGraph & { authProfiles?: FlowConnectorAuthProfile[] };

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

function FlowsCanvasInner({ flowId }: { flowId: string }) {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();
  const organizationId = useAuthStore(
    (s) => s.userPermissions.find((e) => e.organizationId !== null)?.organizationId ?? '',
  );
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

  const [nodes, setNodes, onNodesChangeRaw] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChangeRaw] = useEdgesState<Edge>([]);
  const [rfInstance, setRfInstance] = useState<ReactFlowInstance<Node, Edge> | null>(null);
  const [initialViewport, setInitialViewport] = useState<Viewport | null>(null);
  const [dirty, setDirty] = useState(false);
  const [rightPanel, setRightPanel] = useState<RightPanel>(null);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [proServiceQuoteOpen, setProServiceQuoteOpen] = useState(false);
  const [authProfiles, setAuthProfiles] = useState<FlowConnectorAuthProfile[]>([]);
  const [publishFailedNodes, setPublishFailedNodes] = useState<ReadonlySet<string>>(new Set());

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

  // Canvas is read-only if locked by another user or if the editor has no edit permission
  const isReadOnly = isLockedByOther || !canEdit;

  useUnsavedChangesGuard(dirty && canEdit && !isLockedByOther);

  // Tell the assistant store which flow is active while this page is mounted
  const setActiveFlow = useAssistantStore((s) => s.setActiveFlow);
  useEffect(() => {
    setActiveFlow(flowId);
    return () => setActiveFlow(null);
  }, [flowId, setActiveFlow]);

  // Live-apply assist tool snapshots so per-tool mutations render on the
  // canvas as they happen.
  const latestFlowSnapshot = useAssistantStore((s) => s.latestFlowSnapshot);
  useEffect(() => {
    if (!latestFlowSnapshot) return;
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
    // Stays in-memory only — does not mark the canvas dirty, so the migrated
    // shape persists on the user's next explicit save.
    const flippedNodes = applyUpstreamFlipOnLoad(graph.nodes as Node[], graph.edges as Edge[]);
    setNodes(flippedNodes as Node[]);
    setEdges(graph.edges as Edge[]);
    setAuthProfiles(((graph as FlowGraphWithAuth).authProfiles ?? []) as FlowConnectorAuthProfile[]);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInitialViewport(graph.viewport);
    setDirty(false);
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
    onNodesChangeRaw(changes);
    if (changes.some(c => c.type !== 'select' && c.type !== 'dimensions')) {
      setDirty(true);
    }
  };
  const onEdgesChange: typeof onEdgesChangeRaw = (changes) => {
    onEdgesChangeRaw(changes);
    if (changes.some(c => c.type !== 'select')) {
      setDirty(true);
    }
  };
  const onConnect = (params: Connection) => {
    setEdges((eds) => addEdge(params, eds));
    setNodes((nds) => {
      const next = applyUpstreamFlipOnConnect(nds, params);
      return next === nds ? nds : (next as Node[]);
    });
    setDirty(true);
  };

  const handleSave = async () => {
    if (!rfInstance) return;
    // Block save when locked by another user (server will 409 anyway but UX pre-flight)
    if (isLockedByOther) {
      push({
        variant: 'error',
        title: `This flow is locked by ${lockedByUserId ?? 'another user'}. Unlock or ask them to unlock to save your changes.`,
      });
      return;
    }
    try {
      const rawData = rfInstance.toObject() as FlowGraph;
      const data = normalizeFlowForSave({ ...rawData, authProfiles } as FlowGraphWithAuth) as FlowGraphWithAuth;
      await patch.mutateAsync({ data });
      setDirty(false);
    } catch (err) {
      const axErr = err as { response?: { data?: { code?: string } } };
      const code = axErr?.response?.data?.code;
      if (code === 'FLOW_LOCKED') {
        push({
          variant: 'error',
          title: `This flow is locked by ${lockedByUserId ?? 'another user'}. Unlock or ask them to unlock to save your changes.`,
        });
      } else {
        reportError({ id: 'canvas.save', boundary: 'save', error: err });
      }
    }
  };

  // Cmd+S / Ctrl+S keyboard shortcut to save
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, isReadOnly, rfInstance, patch]);

  // Manifest-aware isValidConnection + drop handler
  const { data: manifests } = useComponentManifests(organizationId);
  const manifestsById = useMemo(
    () => new Map((manifests ?? []).map((m) => [m.componentId, m])),
    [manifests],
  );
  const authTargets = useMemo(
    () => deriveAuthNodeTargets(nodes, manifestsById),
    [nodes, manifestsById],
  );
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
  useEffect(() => {
    setAuthProfiles((prev) => {
      const next = normalizeAuthProfiles(prev, authTargets);
      return areAuthProfilesEqual(prev, next) ? prev : next;
    });
  }, [authTargets]);

  useEffect(() => {
    if (error) {
      reportError({ id: 'canvas.load', boundary: 'load', error });
    }
  }, [error]);
  const selectedNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  const isValidConnection: IsValidConnection<Edge> = useMemo(
    () => buildIsValidConnection(nodes, manifestsById),
    [nodes, manifestsById],
  );
  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) =>
      buildOnDrop({ rfInstance, setNodes, setDirty, manifestsById })(e),
    [rfInstance, setNodes, setDirty, manifestsById],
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

  const openPanelNode = useMemo(
    () => (rightPanel ? nodes.find((n) => n.id === rightPanel.nodeId) ?? null : null),
    [nodes, rightPanel],
  );
  const openPanelManifest = openPanelNode
    ? manifestsById.get((openPanelNode.data as ComponentNodeData)?.componentId ?? '')
    : undefined;

  const authSections = useMemo(() => {
    const vendors = Array.from(new Set(authTargets.map((target) => target.vendor)));
    return vendors.map((vendor) => {
      const profiles = authProfiles.filter((profile) => profile.connectorVendor === vendor);
      const nodeCounts = new Map<string, number>();
      const authFieldMap = new Map<string, string>();
      const nodeRows: Array<{ nodeId: string; label: string; assignedProfileId: string }> = [];
      for (const profile of profiles) nodeCounts.set(profile.profileId, 0);
      for (const target of authTargets) {
        if (target.vendor !== vendor) continue;
        const assigned = getAssignedProfile(authProfiles, vendor, target.nodeId, target.fields);
        if (!assigned) continue;
        nodeCounts.set(assigned.profileId, (nodeCounts.get(assigned.profileId) ?? 0) + 1);
        const node = nodes.find((entry) => entry.id === target.nodeId);
        const componentId = typeof (node?.data as Record<string, unknown> | undefined)?.componentId === 'string'
          ? ((node?.data as Record<string, unknown>).componentId as string)
          : '';
        const manifest = manifestsById.get(componentId);
        for (const authInput of getConnectorAuthInputs(manifest)) {
          authFieldMap.set(authInput.fieldKey, authInput.label);
        }
        nodeRows.push({
          nodeId: target.nodeId,
          label: manifest?.displayName ?? target.nodeId,
          assignedProfileId: assigned.profileId,
        });
      }
      return {
        vendor,
        profiles,
        nodeCounts,
        authFields: Array.from(authFieldMap.entries()).map(([fieldKey, label]) => ({ fieldKey, label })),
        nodes: nodeRows,
      };
    });
  }, [authProfiles, authTargets, manifestsById, nodes]);

  const [authPanelOpen, setAuthPanelOpen] = useState<boolean>(false);
  const authInitialisedRef = useRef(false);
  useEffect(() => {
    // Compute the smart default once, on first non-empty authSections snapshot.
    // After that, user toggles are sticky for the lifetime of the page.
    if (authInitialisedRef.current) return;
    if (authSections.length === 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAuthPanelOpen(hasUnconfiguredAuth(authSections));
    authInitialisedRef.current = true;
  }, [authSections]);
  // Wired through Palette in Tasks 8/9; declared here so the state machinery
  // is co-located with authPanelOpen.
  const toggleAuthPanel = useCallback(() => setAuthPanelOpen((v) => !v), []);

  const onSplitProfile = useCallback((vendor: string) => {
    if (isReadOnly) return;
    setAuthProfiles((prev) => splitAuthProfile(prev, vendor));
    setDirty(true);
  }, [isReadOnly]);

  const onRenameProfile = useCallback((profileId: string, name: string) => {
    if (isReadOnly) return;
    setAuthProfiles((prev) => renameAuthProfile(prev, profileId, name));
    setDirty(true);
  }, [isReadOnly]);

  const onRemoveSplitProfile = useCallback((profileId: string) => {
    if (isReadOnly) return;
    const target = authProfiles.find((profile) => profile.profileId === profileId);
    if (!target) return;
    const vendorProfiles = authProfiles.filter((profile) => profile.connectorVendor === target.connectorVendor);
    const primary = vendorProfiles[0];
    if (!primary || primary.profileId === profileId) return;

    const toReassign = new Set(target.vertexIds ?? []);
    setNodes((nds) =>
      nds.map((node) => {
        if (!toReassign.has(node.id)) return node;
        const data = (node.data ?? {}) as Record<string, unknown>;
        const componentId = typeof data.componentId === 'string' ? data.componentId : '';
        const manifest = manifestsById.get(componentId);
        const authInputs = getConnectorAuthInputs(manifest);
        if (!manifest || manifest.vendor !== target.connectorVendor || authInputs.length === 0) return node;
        const nextData = { ...data };
        for (const authInput of authInputs) {
          nextData[authInput.inputName] = primary.fields?.[authInput.fieldKey] ?? '';
        }
        return {
          ...node,
          data: nextData,
        };
      }),
    );
    setAuthProfiles((prev) => removeSplitAuthProfile(prev, profileId));
    setDirty(true);
  }, [authProfiles, isReadOnly, manifestsById, setNodes]);

  const onProfileFieldChange = useCallback((profileId: string, fieldKey: string, secretRefId: string) => {
    if (isReadOnly) return;
    const targetProfile = authProfiles.find((profile) => profile.profileId === profileId);
    if (!targetProfile) return;
    const affectedNodes = new Set(targetProfile.vertexIds ?? []);
    setNodes((nds) =>
      nds.map((node) => {
        if (!affectedNodes.has(node.id)) return node;
        const data = (node.data ?? {}) as Record<string, unknown>;
        const componentId = typeof data.componentId === 'string' ? data.componentId : '';
        const manifest = manifestsById.get(componentId);
        const authInputs = getConnectorAuthInputs(manifest);
        const authInput = authInputs.find((input) => input.fieldKey === fieldKey);
        if (!authInput || manifest?.vendor !== targetProfile.connectorVendor) return node;
        return { ...node, data: { ...data, [authInput.inputName]: secretRefId } };
      }),
    );
    setAuthProfiles((prev) => updateAuthProfileField(prev, profileId, fieldKey, secretRefId));
    setDirty(true);
  }, [authProfiles, isReadOnly, manifestsById, setNodes]);

  const onAssignNodeProfile = useCallback((vendor: string, nodeId: string, selectedProfileId: string) => {
    if (isReadOnly) return;
    const profile = authProfiles.find((entry) => entry.profileId === selectedProfileId && entry.connectorVendor === vendor);
    if (!profile) return;
    setAuthProfiles((prev) => assignNodeToAuthProfile(prev, vendor, nodeId, selectedProfileId));
    setNodes((nds) =>
      nds.map((node) => {
        if (node.id !== nodeId) return node;
        const data = (node.data ?? {}) as Record<string, unknown>;
        const componentId = typeof data.componentId === 'string' ? data.componentId : '';
        const manifest = manifestsById.get(componentId);
        const authInputs = getConnectorAuthInputs(manifest);
        if (!manifest || manifest.vendor !== vendor || authInputs.length === 0) return node;
        const nextData = { ...data };
        for (const authInput of authInputs) {
          nextData[authInput.inputName] = profile.fields?.[authInput.fieldKey] ?? '';
        }
        return { ...node, data: nextData };
      }),
    );
    setDirty(true);
  }, [authProfiles, isReadOnly, manifestsById, setNodes]);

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

  const flowDataForEstimate = useMemo(
    () => ({
      nodes,
      edges,
      viewport: rfInstance?.getViewport() ?? { x: 0, y: 0, zoom: 1 },
    }),
    [nodes, edges, rfInstance],
  );

  if (isLoading) return <div className="p-4 text-sm text-muted-foreground">{t('canvas.loading')}</div>;
  if (error) {
    return <div className="p-4 text-sm text-muted-foreground">{t('canvas.failedToLoad')}</div>;
  }

  return (
    <div className="h-full w-full flex">
      <Palette
        selectedNodes={selectedNodes}
        manifestsById={manifestsById}
        authSectionsPresent={authSections.length > 0 || instanceSections.length > 0}
        authPanelOpen={authPanelOpen}
        onToggleAuth={toggleAuthPanel}
      />
      {(authSections.length > 0 || instanceSections.length > 0) && authPanelOpen && (
        <AuthenticationPanel
          organizationId={organizationId}
          readOnly={isReadOnly}
          sections={authSections.map(({ vendor, profiles, authFields, nodes, nodeCounts }) => ({
            vendor,
            profiles,
            authFields,
            nodes,
            nodeCounts,
          }))}
          instanceSections={instanceSections}
          availableInstances={availableInstances ?? []}
          instancesLoading={instancesLoading}
          onSplitProfile={onSplitProfile}
          onRenameProfile={onRenameProfile}
          onRemoveSplitProfile={onRemoveSplitProfile}
          onProfileFieldChange={onProfileFieldChange}
          onAssignNodeProfile={onAssignNodeProfile}
          onAssignAllInstance={onAssignAllInstance}
          onAssignVertexInstance={onAssignVertexInstance}
        />
      )}
      <RunEventsProvider orgId={organizationId} flowRunId={activeFlowRunId}>
        <CanvasRunControlsProvider
          value={{
            flowId,
            activeFlowRunId,
            canExecute,
            dirty,
            ensureSaved: handleSave,
            onRunStarted: (flowRunId) => setSearchParams({ run: flowRunId }),
          }}
        >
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
                {t('canvas.readOnly', { user: lockedByUserId ?? 'another user' })}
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

            {/* Test Run button — secondary styling */}
            {flow && (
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

            {/* Run (prod) button */}
            {canEdit && flow && (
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
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={!dirty || patch.isPending}
                data-testid="save-button"
                className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
              >
                {patch.isPending ? t('run.toHere.saving') : dirty ? t('modal.save') : t('dataMapper.saved')}
              </button>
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
              />
            )}
            {canCreatePlatformTemplate && flow && (
              <button
                type="button"
                title={t('canvas.createTemplate')}
                aria-label={t('canvas.createTemplate')}
                data-testid="create-template-button"
                onClick={() => setSaveTemplateOpen(true)}
                className="rounded-md border border-border bg-background px-2 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
              >
                <BookmarkPlus className="h-4 w-4" />
              </button>
            )}
            {canSubmitProServiceQuote && organizationId && (
              <button
                type="button"
                title="Request pro services"
                aria-label="Request pro services"
                data-testid="request-pro-services-button"
                onClick={() => setProServiceQuoteOpen(true)}
                className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
              >
                Request pro services
              </button>
            )}
            <UpdateComponentsButton onUpgraded={() => setDirty(true)} />
            <AssistToggleButton />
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
            readOnly={isReadOnly}
          />
        )}

        </CanvasRunControlsProvider>
      </RunEventsProvider>
      <AssistantPanel />
      <ComponentAssistPopover
        orgId={organizationId}
        flowId={flowId}
        onApplyPatch={applyConfigPatchToVertex}
      />
    </div>
  );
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
      <button
        type="button"
        data-testid="test-run-button"
        disabled={disabled}
        title={title}
        onClick={() => void handleClick()}
        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
      >
        <Play size={12} /> {t('canvas.testRun')}
      </button>

      {dialogOpen && (
        <dialog
          open
          aria-label={t('canvas.testRun.ariaLabel')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
        >
          <div className="rounded-md border border-border bg-background p-4 shadow-lg max-w-sm w-full">
            <h2 className="font-semibold">{t('canvas.testRun.unsavedTitle')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t('canvas.testRun.unsavedBody')}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDialogOpen(false)}
                className="rounded-md border border-border px-3 py-1.5 text-sm"
              >
                {t('canvas.testRun.cancel')}
              </button>
              <button
                type="button"
                onClick={() => { setDialogOpen(false); void executeTestRun(); }}
                className="rounded-md border border-border px-3 py-1.5 text-sm"
              >
                {t('canvas.testRun.testLastSave')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setDialogOpen(false);
                  if (onSave) await onSave();
                  await executeTestRun();
                }}
                className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
              >
                {t('canvas.testRun.saveAndRun')}
              </button>
            </div>
          </div>
        </dialog>
      )}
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

export function FlowsCanvasPage() {
  const { t } = useTranslation('canvas');
  const { id } = useParams<{ id: string }>();
  if (!id) return <div role="alert">{t('canvas.missingFlowId')}</div>;
  return (
    <WebhookSecretCacheProvider>
      <ReactFlowProvider>
        <FlowsCanvasInner flowId={id} />
      </ReactFlowProvider>
    </WebhookSecretCacheProvider>
  );
}
