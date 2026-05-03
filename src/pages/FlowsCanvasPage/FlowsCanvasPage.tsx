import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import {
  ReactFlow, ReactFlowProvider,
  Background, Controls, MiniMap,
  addEdge, useNodesState, useEdgesState,
  type Connection, type Edge, type Node, type ReactFlowInstance, type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { PermissionENUM } from '@integrationbuilder/shared-dto';
import type { FlowGraph } from '@integrationbuilder/shared-dto';
import { useAuthStore } from '@/auth/authStore';
import { useFlow, usePatchFlow } from '@/api/flows/useFlow';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';

function FlowsCanvasInner({ flowId }: { flowId: string }) {
  const organizationId = useAuthStore(
    (s) => s.userPermissions.find((e) => e.organizationId !== null)?.organizationId ?? '',
  );
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canEdit = hasPermission(organizationId, PermissionENUM.FLOW_EDIT);

  const { data: flow, isLoading, error } = useFlow(organizationId, flowId);
  const patch = usePatchFlow(organizationId, flowId);

  const [nodes, setNodes, onNodesChangeRaw] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChangeRaw] = useEdgesState<Edge>([]);
  const [rfInstance, setRfInstance] = useState<ReactFlowInstance<Node, Edge> | null>(null);
  const [initialViewport, setInitialViewport] = useState<Viewport | null>(null);
  const [dirty, setDirty] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useUnsavedChangesGuard(dirty && canEdit);

  useEffect(() => {
    if (!flow) return;
    const graph = flow.data as FlowGraph;
    setNodes(graph.nodes as Node[]);
    setEdges(graph.edges as Edge[]);
    setInitialViewport(graph.viewport);
    setDirty(false);
  }, [flow, setNodes, setEdges]);

  useEffect(() => {
    if (rfInstance && initialViewport) rfInstance.setViewport(initialViewport);
  }, [rfInstance, initialViewport]);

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
      setErrorMsg((err as Error).message);
    }
  };

  if (isLoading) return <div className="p-4 text-sm text-muted-foreground">Loading flow…</div>;
  if (error) return <div role="alert" className="p-4 text-sm text-red-600">Failed to load flow.</div>;

  return (
    <div className="h-full w-full relative">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={canEdit ? onNodesChange : undefined}
        onEdgesChange={canEdit ? onEdgesChange : undefined}
        onConnect={canEdit ? onConnect : undefined}
        onInit={setRfInstance}
        fitView
      >
        <Background />
        <Controls />
        <MiniMap />
      </ReactFlow>
      {canEdit && (
        <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={!dirty || patch.isPending}
            data-testid="save-button"
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {patch.isPending ? 'Saving…' : dirty ? 'Save' : 'Saved'}
          </button>
          {errorMsg && (
            <span role="alert" className="text-sm text-red-600">{errorMsg}</span>
          )}
        </div>
      )}
    </div>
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
