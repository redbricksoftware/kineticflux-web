import type { Edge } from '@xyflow/react';
import type { FlowEdge } from '@kineticflux/shared-dto/runs/flow.entity';

/**
 * Normalize graph edges for the mini preview canvas.
 *
 * The real editor stores per-port handle refs on each edge — `sourceHandle`/
 * `targetHandle` carry the manifest output/input port names (e.g. "result",
 * "config"). The mini node (MiniCanvasNode) deliberately collapses every
 * component to a single card with ONE default target (top) + ONE default
 * source (bottom) handle, neither of which has an id. If we passed the named
 * handle refs through, ReactFlow could not find a matching handle to anchor the
 * edge path and would silently draw no line — even though dagre still stacks
 * the nodes (it only reads edge.source/edge.target node ids). Nulling the refs
 * makes every edge bind node→node via the default handles so the line renders.
 */
export function toMiniCanvasEdges(edges: ReadonlyArray<FlowEdge>): Edge[] {
  return edges.map((e) => ({
    ...e,
    sourceHandle: null,
    targetHandle: null,
    animated: false,
  }));
}
