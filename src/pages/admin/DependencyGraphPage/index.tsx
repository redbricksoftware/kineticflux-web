import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { ReactFlow, Background, Controls } from '@xyflow/react';
import type { Edge, Node } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { EdgeKindENUM } from '@kineticflux/shared-dto/dist/shared/enums/edgeKind.enum';
import { NodeTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums/nodeType.enum';
import { useDependencyAtlas } from '@/api/dependency-graph/useDependencyAtlas';
import { layoutGraph } from './layout';
import { FlowNode } from './nodes/FlowNode';
import { ConnectorInstanceNode } from './nodes/ConnectorInstanceNode';
import { SecretRefNode } from './nodes/SecretRefNode';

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

export function DependencyGraphPage() {
  const { t } = useTranslation('admin');
  const { orgId = '' } = useParams<{ orgId: string }>();
  const { data, isLoading, error } = useDependencyAtlas(orgId);

  void isLoading;

  const laid = useMemo(() => {
    if (!data) return { nodes: [] as Node[], edges: [] as Edge[] };
    const ns: Node[] = data.nodes.map((n) => ({
      id: n.id,
      type: nodeTypeKey(n.type),
      position: { x: 0, y: 0 },
      data: { label: n.id, nodeType: n.type },
    }));
    const es: Edge[] = data.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      style: e.kind === EdgeKindENUM.FLOW_USES_SECRET_REF ? { strokeDasharray: '4 4' } : undefined,
    }));
    return layoutGraph(ns, es);
  }, [data]);

  if (error) {
    return (
      <div className="p-4 text-red-600">{t('dependencyGraph.errors.loadFailed')}</div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <header className="p-4">
        <h1 className="text-xl font-semibold">{t('dependencyGraph.title')}</h1>
        <p className="text-sm text-gray-500">{t('dependencyGraph.subtitle')}</p>
      </header>
      <div className="flex-1" data-testid="atlas-canvas">
        <ReactFlow
          nodes={laid.nodes}
          edges={laid.edges}
          nodeTypes={nodeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          fitView
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
}
