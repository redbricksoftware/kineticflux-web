/**
 * Pure helper functions for Loop/LoopEnd pair management on the canvas.
 *
 * All functions are side-effect-free and depend only on their arguments —
 * no React hooks, no imports from xyflow. Keeps them unit-testable without
 * a DOM.
 */
import type { Edge } from '@xyflow/react';
import { FlowEdgeKindENUM } from '@kineticflux/shared-dto/enums/index';
import { loopScopes, type LoopScopes } from '@kineticflux/shared-dto/flow-graph/loopBody';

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

type LoopEdge = Pick<Edge, 'source' | 'target'> & Partial<Pick<Edge, 'sourceHandle' | 'targetHandle' | 'data'>>;

/** Where every vertex runs, by the rule of the engine (`loopScopes` in shared-dto). */
function scopesOfGraph(
  nodes: ReadonlyArray<LoopHelperNode>,
  edges: ReadonlyArray<LoopEdge>,
): { loops: { loopId: string; endId: string }[]; scopes: LoopScopes } {
  const loops = nodes.flatMap(({ id, data }) => {
    const { componentId, endVertexId } = toRecord(data);
    return componentId === 'core.loop' && typeof endVertexId === 'string' && endVertexId
      ? [{ loopId: id, endId: endVertexId }]
      : [];
  });
  const scopes = loopScopes(loops, edges.map((e) => ({
    from: e.source,
    output: e.sourceHandle ?? '',
    to: e.target,
    input: e.targetHandle ?? '',
    isError: e.data?.kind === FlowEdgeKindENUM.ERROR,
  })));
  return { loops, scopes };
}

/**
 * The body of every loop, by the ID of its Loop vertex: the steps that run once per
 * item, side branches such as an error handler included. Loop and LoopEnd themselves
 * are not in it. A step can be in the bodies of several loops, and run outside as well.
 */
export function loopBodyIds(
  nodes: ReadonlyArray<LoopHelperNode>,
  edges: ReadonlyArray<LoopEdge>,
): Map<string, ReadonlySet<string>> {
  const { loops, scopes } = scopesOfGraph(nodes, edges);
  return new Map(loops.map(({ loopId }) => [loopId, scopes.bodyOf(loopId)]));
}

/** Whether the value of an edge can reach its target: not from behind a loop into its body. */
export function edgeCounts(
  edge: LoopEdge,
  nodes: ReadonlyArray<LoopHelperNode>,
  edges: ReadonlyArray<LoopEdge>,
): boolean {
  const { scopes } = scopesOfGraph(nodes, [...edges, edge]);
  return scopes.scopesOf(edge.target).some((scope) =>
    scopes.edgesInto(edge.target, scope).some((e) =>
      e.from === edge.source && e.output === (edge.sourceHandle ?? '') && e.input === (edge.targetHandle ?? '')));
}

/** How many loops are around a vertex wherever it runs: 0 if it also runs outside of them. */
export function loopDepth(
  vertexId: string,
  nodes: ReadonlyArray<LoopHelperNode>,
  edges: ReadonlyArray<LoopEdge>,
): number {
  const { scopes } = scopesOfGraph(nodes, edges);
  return Math.min(...scopes.scopesOf(vertexId).map((scope) => scopes.loopsAround(scope).length));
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
