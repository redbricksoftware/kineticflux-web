import dagre from 'dagre';
import type { Edge, Node } from '@xyflow/react';

const NODE_WIDTH = 180;
const NODE_HEIGHT = 48;

export function layoutGraph<TNode extends Node, TEdge extends Edge>(
  nodes: TNode[],
  edges: TEdge[],
): { nodes: TNode[]; edges: TEdge[] } {
  const g = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'LR', nodesep: 50, ranksep: 80 });
  for (const n of nodes) g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  for (const e of edges) g.setEdge(e.source, e.target);
  dagre.layout(g);
  return {
    nodes: nodes.map((n) => ({
      ...n,
      position: { x: g.node(n.id).x - NODE_WIDTH / 2, y: g.node(n.id).y - NODE_HEIGHT / 2 },
    })),
    edges,
  };
}
