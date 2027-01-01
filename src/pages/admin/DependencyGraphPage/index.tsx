import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { ReactFlow, Background, Controls } from '@xyflow/react';
import type { Edge, Node } from '@xyflow/react';
import { EdgeKindENUM } from '@kineticflux/shared-dto/enums/edgeKind.enum';
import { NodeTypeENUM } from '@kineticflux/shared-dto/enums/nodeType.enum';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useDependencyAtlas } from '@/api/dependency-graph/useDependencyAtlas';
import { useReconcileOrg } from '@/api/dependency-graph/useReconcileOrg';
import { useCanvasColorMode } from '@/canvas/useCanvasColorMode';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorState } from '@/components/ui';
import { layoutGraph } from './layout';
import { FlowNode } from './nodes/FlowNode';
import { ConnectorInstanceNode } from './nodes/ConnectorInstanceNode';
import { SecretRefNode } from './nodes/SecretRefNode';
import { FilterPanel } from './FilterPanel';
import { SidePanel } from './SidePanel';

const ALL_NODE_TYPES: NodeTypeENUM[] = [
  NodeTypeENUM.FLOW,
  NodeTypeENUM.CONNECTOR_INSTANCE,
  NodeTypeENUM.SECRET_REF,
];

const nodeTypes = {
  flowNode: FlowNode,
  connectorInstanceNode: ConnectorInstanceNode,
  secretRefNode: SecretRefNode,
} as const;

function nodeTypeKey(t: NodeTypeENUM): string {
  switch (t) {
    case NodeTypeENUM.FLOW:
      return 'flowNode';
    case NodeTypeENUM.CONNECTOR_INSTANCE:
      return 'connectorInstanceNode';
    case NodeTypeENUM.SECRET_REF:
      return 'secretRefNode';
  }
}

interface SelectedNode {
  id: string;
  type: NodeTypeENUM;
  name?: string | null;
}

export function DependencyGraphPage() {
  const { t } = useTranslation('admin');
  const canvasColorMode = useCanvasColorMode();
  const { orgId = '' } = useParams<{ orgId: string }>();

  const [nodeTypeFilter, setNodeTypeFilter] = useState<NodeTypeENUM[]>(ALL_NODE_TYPES);
  const [selectedNode, setSelectedNode] = useState<SelectedNode | null>(null);

  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canReconcile = hasPermission(orgId, PermissionENUM.ORG_DEPENDENCY_GRAPH_ADMIN);

  const pushAlert = useAlertStore((s) => s.push);

  // Unfiltered: the filter of svc is on the flows' side of each dependency only.
  const { data, isError, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = useDependencyAtlas(orgId);

  const reconcileMutation = useReconcileOrg(orgId);

  const handleReconcile = () => {
    reconcileMutation.mutate(undefined, {
      onSuccess: (result) => {
        pushAlert({
          variant: 'success',
          title: t('dependencyGraph.reconcile.success', {
            flowsScanned: result.flowsScanned,
            edgesAdded: result.edgesAdded,
            edgesRemoved: result.edgesRemoved,
          }),
        });
      },
    });
  };

  const baseLayout = useMemo(() => {
    if (!data) return { nodes: [] as Node[], edges: [] as Edge[] };
    const shown = new Map(
      data.pages.flatMap((p) => p.nodes).filter((n) => nodeTypeFilter.includes(n.type)).map((n) => [n.id, n]),
    );
    const edges = new Map(
      data.pages.flatMap((p) => p.edges).filter((e) => shown.has(e.source) && shown.has(e.target)).map((e) => [e.id, e]),
    );
    const ns: Node[] = [...shown.values()].map((n) => ({
      id: n.id,
      type: nodeTypeKey(n.type),
      position: { x: 0, y: 0 },
      data: { label: n.name ?? n.id, name: n.name, id: n.id, nodeType: n.type },
    }));
    const es: Edge[] = [...edges.values()].map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      style: e.kind === EdgeKindENUM.FLOW_USES_SECRET_REF ? { strokeDasharray: '4 4' } : undefined,
    }));
    return layoutGraph(ns, es);
  }, [data, nodeTypeFilter]);

  const laidNodes = useMemo(
    () => baseLayout.nodes.map((n) => ({ ...n, selected: n.id === selectedNode?.id })),
    [baseLayout.nodes, selectedNode?.id],
  );
  const laid = useMemo(
    () => ({ nodes: laidNodes, edges: baseLayout.edges }),
    [laidNodes, baseLayout.edges],
  );

  if (isError && !data) {
    return (
      <div className="p-4">
        <ErrorState title={t('dependencyGraph.errors.loadFailed')} />
      </div>
    );
  }

  return (
    <div className="flex h-full">
      {/* Left filter panel */}
      <aside className="w-56 shrink-0 border-r">
        <FilterPanel value={nodeTypeFilter} onChange={setNodeTypeFilter} />
      </aside>

      {/* Main content */}
      <div className="flex flex-1 flex-col min-w-0">
        <div className="p-4">
          <PageHeader
            title={t('dependencyGraph.title')}
            description={t('dependencyGraph.subtitle')}
            actions={
              canReconcile ? (
                <PrimaryButton
                  type="button"
                  onClick={handleReconcile}
                  disabled={reconcileMutation.isPending}
                  data-testid="reconcile-button"
                >
                  {reconcileMutation.isPending
                    ? t('dependencyGraph.reconcile.running')
                    : t('dependencyGraph.reconcile.button')}
                </PrimaryButton>
              ) : undefined
            }
          />
        </div>

        {hasNextPage && (
          <div className="flex items-center gap-3 px-4 pb-4 text-sm" role="status">
            <span>{t('dependencyGraph.partial')}</span>
            <SecondaryButton type="button" onClick={() => void fetchNextPage()} disabled={isFetchingNextPage}>
              {isFetchingNextPage ? t('dependencyGraph.loadingMore') : t('dependencyGraph.loadMore')}
            </SecondaryButton>
          </div>
        )}
        {isFetchNextPageError && (
          <p role="alert" className="px-4 pb-4 text-sm text-destructive">{t('dependencyGraph.errors.loadFailed')}</p>
        )}
        {nodeTypeFilter.length === 0 && <p className="px-4 pb-4 text-sm text-muted-fg">{t('dependencyGraph.nothingChosen')}</p>}

        <div className="flex-1" data-testid="atlas-canvas">
          <ReactFlow
            forceColorMode={canvasColorMode}
            nodes={laid.nodes}
            edges={laid.edges}
            nodeTypes={nodeTypes}
            nodesDraggable={false}
            nodesConnectable={false}
            fitView
            onNodeClick={(_event, node) => {
              const nodeType = node.data?.nodeType as NodeTypeENUM | undefined;
              const nodeName = typeof node.data?.name === 'string' ? node.data.name : null;
              if (nodeType) {
                setSelectedNode({ id: node.id, type: nodeType, name: nodeName });
              }
            }}
          >
            <Background />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </div>

      {/* Right side panel */}
      <SidePanel orgId={orgId} selected={selectedNode} />
    </div>
  );
}
