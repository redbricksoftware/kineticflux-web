import { useMemo } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  type Node,
  type Edge,
} from '@xyflow/react';
import dagre from 'dagre';
import { useCanvasColorMode } from '@/canvas/useCanvasColorMode';
import { MiniCanvasNode, MINI_CANVAS_NODE_TYPE, type MiniCanvasNodeData } from './MiniCanvasNode';
import { toMiniCanvasEdges } from './miniCanvasEdges';
import { usePipelineGraph } from './usePipelineGraph';

const nodeTypes = { [MINI_CANVAS_NODE_TYPE]: MiniCanvasNode } as const;

const NODE_W = 176; // matches the w-44 on MiniCanvasNode
const NODE_H = 56;

/**
 * Run dagre top-to-bottom layout over `nodes` + `edges` and return
 * positioned copies. Dagre mutates its graph in place, so we always
 * create a fresh graph per call.
 */
function layoutTopDown(nodes: ReadonlyArray<Node>, edges: ReadonlyArray<Edge>): Node[] {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'TB', nodesep: 30, ranksep: 40 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { width: NODE_W, height: NODE_H });
  for (const e of edges) g.setEdge(e.source, e.target);
  dagre.layout(g);
  return nodes.map((n) => {
    const pos = g.node(n.id);
    return {
      ...n,
      position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 },
    };
  });
}

interface Props {
  orgId: string;
  flowId: string;
  onSelectVertex: (vertexId: string) => void;
}

function MiniCanvasInner({ orgId, flowId, onSelectVertex }: Props) {
  const canvasColorMode = useCanvasColorMode();
  const graph = usePipelineGraph(orgId, flowId);

  const { nodes, edges } = useMemo(() => {
    if (!graph) return { nodes: [] as Node[], edges: [] as Edge[] };
    // Re-type each node to MINI_CANVAS_NODE_TYPE and inject onSelect so the
    // node renderer can fire the container callback. onSelect IS embedded in
    // each node's data object — this memo only stays stable because the
    // caller (PipelinePane) passes the referentially-stable setSelectedVertexId
    // state setter as the prop. If onSelect identity changes on every parent
    // render the memo will recompute on every render, forcing a full re-layout.
    // Callers MUST pass a stable (e.g. useState setter or useCallback) reference
    // (web-15-F2: the old comment claimed to avoid stuffing the function but the
    // code has always done exactly that).
    const layoutNodes: Node[] = (graph.nodes ?? []).map((n) => ({
      ...n,
      type: MINI_CANVAS_NODE_TYPE,
      draggable: false,
      selectable: true,
      connectable: false,
      data: { ...(n.data as MiniCanvasNodeData), onSelect: onSelectVertex } satisfies MiniCanvasNodeData,
    }));
    // Normalize edges for the mini canvas: strip per-port handle refs so each
    // edge anchors to the mini node's single default handle pair (see
    // toMiniCanvasEdges). Edge interactivity is already governed at the
    // ReactFlow component level via elementsSelectable, nodesConnectable, and the
    // absence of an onEdgeClick handler.
    const layoutEdges: Edge[] = toMiniCanvasEdges(graph.edges ?? []);
    return { nodes: layoutTopDown(layoutNodes, layoutEdges), edges: layoutEdges };
  }, [graph, onSelectVertex]);

  return (
    <ReactFlow
      forceColorMode={canvasColorMode}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable
      panOnDrag
      zoomOnScroll
      fitView
      deleteKeyCode={null}
      proOptions={{ hideAttribution: true }}
    >
      <Background />
    </ReactFlow>
  );
}

export function MiniCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <MiniCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
