import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useParams, useSearchParams } from 'react-router';
import {
  ReactFlow, ReactFlowProvider,
  Background, Controls, MiniMap,
  addEdge, useNodesState, useEdgesState,
  type Connection, type Edge, type IsValidConnection, type Node, type ReactFlowInstance, type Viewport,
  ConnectionLineType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { BookmarkPlus, Settings } from 'lucide-react';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import SaveAsTemplateModal from '@/modals/SaveAsTemplateModal';
import { FlowInfoModal } from '@/modals/FlowInfoModal/FlowInfoModal';
import { AssistantPanel } from '@/modals/AssistantPanel';
import { ComponentAssistPopover } from '@/modals/ComponentAssistPopover';
import { useAuthStore } from '@/auth/authStore';
import { useAssistantStore } from '@/stores/assistantStore';
import { useThemeStore } from '@/stores/themeStore';
import { useFlow, usePatchFlow } from '@/api/flows/useFlow';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { ComponentNode } from './nodes/ComponentNode';
import { CanvasRunControlsProvider } from './nodes/CanvasRunControlsContext';
import { Palette } from './Palette/Palette';
import { useComponentManifests } from './Palette/useComponentManifests';
import { buildIsValidConnection, buildOnDrop, onDragOver } from './canvasHelpers';
import { formatFlowSaveError } from './saveErrors';
import { RunEventsProvider, useRunEventsContext } from './runs/RunEventsContext';
import { NodeEditorPanel } from './NodeEditorPanel';
import { RunErrorPill } from './runs/RunErrorPill';
import { StopButton } from './StopButton';
import { RunButton } from './RunButton';
import { AssistToggleButton } from './toolbar/AssistToggleButton';

// Module-scope: prevents xyflow remount on every render
const nodeTypes = { [COMPONENT_NODE_TYPE]: ComponentNode } as const;
const defaultEdgeOptions = { type: 'default' } as const; // bezier (ReactFlow default)

type RightPanel = { nodeId: string; initialTab?: 'config' | 'advanced' | 'output' } | null;

function FlowsCanvasInner({ flowId }: { flowId: string }) {
  const organizationId = useAuthStore(
    (s) => s.userPermissions.find((e) => e.organizationId !== null)?.organizationId ?? '',
  );
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canEdit = hasPermission(organizationId, PermissionENUM.FLOW_EDIT);
  const canExecute = hasPermission(organizationId, PermissionENUM.FLOW_EXECUTE);
  const canSaveTemplate =
    hasPermission(null, PermissionENUM.TEMPLATE_CREATE_PLATFORM) ||
    (organizationId ? hasPermission(organizationId, PermissionENUM.TEMPLATE_CREATE_ORG) : false);

  const themePref = useThemeStore((s) => s.pref);
  const rfColorMode = useMemo((): 'light' | 'dark' | 'system' => {
    if (themePref === 'system') return 'system';
    return themePref;
  }, [themePref]);

  // activeFlowRunId is set by the RunButton via setSearchParams on successful run kickoff.
  const [searchParams, setSearchParams] = useSearchParams();
  const activeFlowRunId = searchParams.get('run');

  const { data: flow, isLoading, error } = useFlow(organizationId, flowId);
  const patch = usePatchFlow(organizationId, flowId);

  const [nodes, setNodes, onNodesChangeRaw] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChangeRaw] = useEdgesState<Edge>([]);
  const [rfInstance, setRfInstance] = useState<ReactFlowInstance<Node, Edge> | null>(null);
  const [initialViewport, setInitialViewport] = useState<Viewport | null>(null);
  const [dirty, setDirty] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rightPanel, setRightPanel] = useState<RightPanel>(null);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [flowInfoOpen, setFlowInfoOpen] = useState(false);

  useUnsavedChangesGuard(dirty && canEdit);

  // Tell the assistant store which flow is active while this page is mounted
  const setActiveFlow = useAssistantStore((s) => s.setActiveFlow);
  useEffect(() => {
    setActiveFlow(flowId);
    return () => setActiveFlow(null);
  }, [flowId, setActiveFlow]);

  // Live-apply assist tool snapshots so per-tool mutations render on the
  // canvas as they happen. Don't touch dirty state — assist persists at
  // end-of-turn via flowsService.updateData, after which useFlow refetches
  // and the existing `flow`-driven effect below resyncs cleanly.
  const latestFlowSnapshot = useAssistantStore((s) => s.latestFlowSnapshot);
  useEffect(() => {
    if (!latestFlowSnapshot) return;
    setNodes(latestFlowSnapshot.nodes as Node[]);
    setEdges(latestFlowSnapshot.edges as Edge[]);
  }, [latestFlowSnapshot, setNodes, setEdges]);

  useEffect(() => {
    if (!flow) return;
    const graph = flow.data as FlowGraph;
    setNodes(graph.nodes as Node[]);
    setEdges(graph.edges as Edge[]);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInitialViewport(graph.viewport);
    setDirty(false);
  }, [flow, setNodes, setEdges]);

  useEffect(() => {
    if (rfInstance && initialViewport) rfInstance.setViewport(initialViewport);
  }, [rfInstance, initialViewport]);

  // Drive the right-side editor panel from xyflow selection state.
  // - Exactly 1 node selected → open the editor for it (preserve initialTab if
  //   the panel was just opened by RunErrorPill jump-to-vertex).
  // - 0 or >1 nodes selected → close.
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
    setDirty(true);
  };

  const handleSave = async () => {
    if (!rfInstance) return;
    setErrorMsg(null);
    try {
      const data = rfInstance.toObject() as FlowGraph;
      await patch.mutateAsync({ data });
      setDirty(false);
    } catch (err) {
      setErrorMsg(formatFlowSaveError(err));
    }
  };

  // Cmd+S / Ctrl+S keyboard shortcut to save
  useEffect(() => {
    if (!canEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        void handleSave();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, rfInstance, patch]);

  // Manifest-aware isValidConnection + drop handler
  const { data: manifests } = useComponentManifests(organizationId);
  const manifestsById = useMemo(
    () => new Map((manifests ?? []).map((m) => [m.componentId, m])),
    [manifests],
  );
  const selectedNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  const isValidConnection: IsValidConnection<Edge> = useMemo(
    () => buildIsValidConnection(nodes, manifestsById),
    [nodes, manifestsById],
  );
  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) =>
      buildOnDrop({ rfInstance, setNodes, setDirty })(e),
    [rfInstance, setNodes, setDirty],
  );

  // Apply an Assist-popover patch to the named vertex. Mirrors the input-edit
  // pathway in `ComponentNode.setInputValue` and `NodeEditorPanel.onChange` —
  // node.data is flat (input values keyed by inputName), no `config` nesting.
  // Marks the flow dirty so the Save button lights up.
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

  // Right-panel state derivation
  const openPanelNode = useMemo(
    () => (rightPanel ? nodes.find((n) => n.id === rightPanel.nodeId) ?? null : null),
    [nodes, rightPanel],
  );
  const openPanelManifest = openPanelNode
    ? manifestsById.get((openPanelNode.data as ComponentNodeData)?.componentId ?? '')
    : undefined;

  // Select the failing vertex (which auto-opens the editor panel) and jump to
  // the Output tab so the error is visible immediately.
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

  if (isLoading) return <div className="p-4 text-sm text-muted-foreground">Loading flow…</div>;
  if (error) return <div role="alert" className="p-4 text-sm text-red-600">Failed to load flow.</div>;

  return (
    <div className="h-full w-full flex">
      <Palette selectedNodes={selectedNodes} manifestsById={manifestsById} />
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
          onDragOver={canEdit ? onDragOver : undefined}
          onDrop={canEdit ? onDrop : undefined}
        >
          <ReactFlow
            nodeTypes={nodeTypes}
            nodes={nodes}
            edges={edges}
            defaultEdgeOptions={defaultEdgeOptions}
            connectionLineType={ConnectionLineType.Bezier}
            colorMode={rfColorMode}
            onNodesChange={canEdit ? onNodesChange : undefined}
            onEdgesChange={canEdit ? onEdgesChange : undefined}
            onConnect={canEdit ? onConnect : undefined}
            isValidConnection={canEdit ? isValidConnection : undefined}
            onInit={setRfInstance}
            fitView
          >
            <Background color="var(--color-border)" />
            <Controls />
            <MiniMap nodeColor="var(--color-muted)" maskColor="var(--color-bg)" />
          </ReactFlow>
          <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
            {activeFlowRunId && (
              <RunErrorPill
                orgId={organizationId}
                flowRunId={activeFlowRunId}
                onJumpToVertex={jumpToVertex}
              />
            )}
            {canEdit && (
              <>
                {flow && (
                  <RunButton
                    flow={{ flowId, isActive: flow.isActive }}
                    orgId={organizationId}
                    canExecute={canExecute}
                    dirty={dirty}
                    onSave={handleSave}
                    onStarted={(flowRunId) => setSearchParams({ run: flowRunId })}
                  />
                )}
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={!dirty || patch.isPending}
                  data-testid="save-button"
                  className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
                >
                  {patch.isPending ? 'Saving…' : dirty ? 'Save' : 'Saved'}
                </button>
                <button
                  type="button"
                  aria-label="Flow info"
                  title="Flow info"
                  onClick={() => setFlowInfoOpen(true)}
                  className="rounded-md border border-border bg-background px-2 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
                >
                  <Settings className="h-4 w-4" />
                </button>
                <AssistToggleButton />
                {errorMsg && (
                  <span role="alert" className="text-sm text-red-600">{errorMsg}</span>
                )}
              </>
            )}
            {canSaveTemplate && (
              <button
                type="button"
                title="Save as Template"
                data-testid="save-as-template-button"
                onClick={() => setSaveTemplateOpen(true)}
                className="rounded-md border border-border bg-background px-2 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
              >
                <BookmarkPlus className="h-4 w-4" />
              </button>
            )}
          </div>
          {canSaveTemplate && (
            <SaveAsTemplateModal
              open={saveTemplateOpen}
              onClose={() => setSaveTemplateOpen(false)}
              flow={{
                flowId: flow?.flowId,
                organizationId: flow?.organizationId ?? organizationId,
                data: flow?.data
                  ? { nodes: flow.data.nodes, edges: flow.data.edges }
                  : undefined,
              }}
            />
          )}
          {canEdit && flow && (
            <FlowInfoModal
              open={flowInfoOpen}
              organizationId={organizationId}
              flowId={flowId}
              initialName={flow.name}
              initialDescription={flow.description ?? null}
              initialIcon={flow.icon}
              initialGradient={flow.gradient}
              onClose={() => setFlowInfoOpen(false)}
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
            initialTab={rightPanel.initialTab}
            onClose={() => {
              // Clear xyflow's selection so the panel doesn't immediately reopen.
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

function NodeEditorPanelContextWrapper(props: {
  orgId: string;
  flowRunId: string | null;
  nodeId: string;
  nodeData: Record<string, unknown>;
  manifest: ComponentManifestDTO;
  edges: ReadonlyArray<Edge>;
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
    />
  );
}

export function FlowsCanvasPage() {
  const { id } = useParams<{ id: string }>();
  if (!id) return <div role="alert">Missing flow id</div>;
  return (
    <ReactFlowProvider>
      <FlowsCanvasInner flowId={id} />
    </ReactFlowProvider>
  );
}
