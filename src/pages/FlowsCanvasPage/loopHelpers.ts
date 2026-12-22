/**
 * Pure helper functions for Loop/LoopEnd pair management on the canvas.
 *
 * All functions are side-effect-free and depend only on their arguments —
 * no React hooks, no imports from xyflow. Keeps them unit-testable without
 * a DOM.
 */
import type { Edge } from '@xyflow/react';
import { loopBodies } from '@kineticflux/shared-dto/flow-graph/loopBody';

/** Minimal node shape needed by these helpers. */
export interface LoopHelperNode {
  id: string;
  data: unknown;
}

/** Cast data to a plain record safely. */
function toRecord(data: unknown): Record<string, unknown> {
  if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
    return data as Record<string, unknown>;
  }
  return {};
}

/**
 * Returns the paired vertex ID for a Loop or LoopEnd vertex, or `null` when
 * the node is not part of a loop pair or the pair is not present in the graph.
 *
 * - For a Loop node (`componentId === 'core.loop'`): returns `data.endVertexId`
 *   if a node with that ID exists.
 * - For a LoopEnd node (`componentId === 'core.loop-end'`): returns `data.loopId`
 *   if a node with that ID exists.
 */
export function findPairedLoopVertex(
  nodeId: string,
  nodes: ReadonlyArray<LoopHelperNode>,
): string | null {
  const node = nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const data = toRecord(node.data);

  if (data.componentId === 'core.loop') {
    const pairedId = typeof data.endVertexId === 'string' ? data.endVertexId : null;
    if (!pairedId) return null;
    return nodes.some((n) => n.id === pairedId) ? pairedId : null;
  }

  if (data.componentId === 'core.loop-end') {
    const pairedId = typeof data.loopId === 'string' ? data.loopId : null;
    if (!pairedId) return null;
    return nodes.some((n) => n.id === pairedId) ? pairedId : null;
  }

  return null;
}

/**
 * Returns `true` when the node is a Loop or LoopEnd vertex that has a
 * corresponding paired vertex present in the graph.
 */
export function isLoopPairVertex(
  nodeId: string,
  nodes: ReadonlyArray<LoopHelperNode>,
): boolean {
  return findPairedLoopVertex(nodeId, nodes) !== null;
}

type LoopEdge = Pick<Edge, 'source' | 'target' | 'sourceHandle'>;

/**
 * The body of every loop, by the ID of its Loop vertex: the steps that run once per
 * item, side branches such as an error handler included. The rule is that of the
 * engine (`loopBodies` in shared-dto). Loop and LoopEnd themselves are not in it.
 */
export function loopBodyIds(
  nodes: ReadonlyArray<LoopHelperNode>,
  edges: ReadonlyArray<LoopEdge>,
): Map<string, ReadonlySet<string>> {
  const loops = nodes.flatMap(({ id, data }) => {
    const { componentId, endVertexId } = toRecord(data);
    return componentId === 'core.loop' && typeof endVertexId === 'string' && endVertexId
      ? [{ loopId: id, endId: endVertexId }]
      : [];
  });
  const bodies = loopBodies(loops, edges.map((e) => ({ from: e.source, output: e.sourceHandle ?? '', to: e.target })));
  return new Map([...bodies].map(([loopId, { steps }]) => [loopId, steps]));
}

/** The IDs of all vertices that lead to `vertexId`. */
export function getUpstreamNodeIds(vertexId: string, edges: ReadonlyArray<Pick<Edge, 'source' | 'target'>>): string[] {
  const seen = new Set([vertexId]);
  // The loop also visits the IDs it adds.
  for (const id of seen) for (const e of edges) if (e.target === id) seen.add(e.source);
  seen.delete(vertexId);
  return [...seen];
}

/**
 * Returns true when the given batch of remove-change IDs contains a Loop or
 * LoopEnd vertex whose paired partner is NOT also in the batch — i.e., a
 * confirmation dialog must be shown before proceeding.
 *
 * This is the canonical interception predicate extracted from
 * FlowsCanvasPage.onNodesChange so both the handler and its test share the
 * same implementation (web-20-F4 fix).
 */
export function batchLoopDeleteRequired(
  removeIds: ReadonlySet<string>,
  nodes: ReadonlyArray<LoopHelperNode>,
): boolean {
  for (const id of removeIds) {
    const pairedId = findPairedLoopVertex(id, nodes);
    if (pairedId !== null && !removeIds.has(pairedId)) {
      return true;
    }
  }
  return false;
}

/** The number of vertices in the body of a loop. */
export function countLoopBodyVertices(
  loopId: string,
  nodes: ReadonlyArray<LoopHelperNode>,
  edges: ReadonlyArray<LoopEdge>,
): number {
  return loopBodyIds(nodes, edges).get(loopId)?.size ?? 0;
}
