/**
 * Pure helper functions for Loop/LoopEnd pair management on the canvas.
 *
 * All functions are side-effect-free and depend only on their arguments —
 * no React hooks, no imports from xyflow. Keeps them unit-testable without
 * a DOM.
 */
import type { Edge } from '@xyflow/react';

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

/**
 * Returns the set of vertex IDs that belong to the body of the loop bounded
 * by `loopId` (Loop) and `loopEndId` (LoopEnd).
 *
 * Body vertices are those reachable from Loop's outputs (forward BFS) that
 * can also reach LoopEnd (backward BFS intersection). The Loop and LoopEnd
 * nodes themselves are NOT included.
 *
 * Algorithm:
 * 1. Forward BFS from loopId — collect all reachable vertex IDs.
 * 2. Backward BFS from loopEndId — collect all ancestor vertex IDs.
 * 3. Intersection minus {loopId, loopEndId} = body.
 */
export function getLoopBodyVertexIds(
  loopId: string,
  loopEndId: string,
  nodes: ReadonlyArray<LoopHelperNode>,
  edges: ReadonlyArray<Pick<Edge, 'source' | 'target'>>,
): Set<string> {
  const nodeIds = new Set(nodes.map((n) => n.id));

  // Build adjacency maps.
  const forward = new Map<string, string[]>(); // source → targets
  const backward = new Map<string, string[]>(); // target → sources
  for (const e of edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) continue;
    const fwd = forward.get(e.source) ?? [];
    fwd.push(e.target);
    forward.set(e.source, fwd);
    const bwd = backward.get(e.target) ?? [];
    bwd.push(e.source);
    backward.set(e.target, bwd);
  }

  function bfs(startId: string, adj: Map<string, string[]>): Set<string> {
    const visited = new Set<string>();
    const queue = [startId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const next of adj.get(cur) ?? []) {
        if (!visited.has(next)) queue.push(next);
      }
    }
    return visited;
  }

  const forwardReachable = bfs(loopId, forward);
  const backwardReachable = bfs(loopEndId, backward);

  const body = new Set<string>();
  for (const id of forwardReachable) {
    if (backwardReachable.has(id) && id !== loopId && id !== loopEndId) {
      body.add(id);
    }
  }
  return body;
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

/**
 * Returns the count of vertices in the loop body.
 * Convenience wrapper over `getLoopBodyVertexIds`.
 */
export function countLoopBodyVertices(
  loopId: string,
  loopEndId: string,
  nodes: ReadonlyArray<LoopHelperNode>,
  edges: ReadonlyArray<Pick<Edge, 'source' | 'target'>>,
): number {
  return getLoopBodyVertexIds(loopId, loopEndId, nodes, edges).size;
}
