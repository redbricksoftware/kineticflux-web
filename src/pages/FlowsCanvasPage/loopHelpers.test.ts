import { describe, it, expect } from 'vitest';
import { FlowEdgeKindENUM } from '@kineticflux/shared-dto/enums/index';
import {
  findPairedLoopVertex,
  isLoopPairVertex,
  countLoopBodyVertices,
  loopBodyIds,
  loopDepth,
} from './loopHelpers';
import type { LoopHelperNode } from './loopHelpers';

// ── Test fixtures ─────────────────────────────────────────────────────────────

function loopNode(id: string, endVertexId: string): LoopHelperNode {
  return { id, data: { componentId: 'core.loop', endVertexId } };
}

function loopEndNode(id: string, loopId: string): LoopHelperNode {
  return { id, data: { componentId: 'core.loop-end', loopId } };
}

function bodyNode(id: string): LoopHelperNode {
  return { id, data: { componentId: 'core.http-request' } };
}

// A simple chain: loopA → body1 → body2 → loopEndA
const LOOP_A = 'loop-a';
const LOOP_END_A = 'loop-end-a';
const BODY_1 = 'body-1';
const BODY_2 = 'body-2';

const BASE_NODES: LoopHelperNode[] = [
  loopNode(LOOP_A, LOOP_END_A),
  loopEndNode(LOOP_END_A, LOOP_A),
  bodyNode(BODY_1),
  bodyNode(BODY_2),
];

const BASE_EDGES = [
  { source: LOOP_A, sourceHandle: 'item', target: BODY_1 },
  { source: BODY_1, target: BODY_2 },
  { source: BODY_2, target: LOOP_END_A },
];

// ── findPairedLoopVertex ──────────────────────────────────────────────────────

describe('findPairedLoopVertex', () => {
  it('returns endVertexId for a Loop node when paired LoopEnd exists', () => {
    expect(findPairedLoopVertex(LOOP_A, BASE_NODES)).toBe(LOOP_END_A);
  });

  it('returns loopId for a LoopEnd node when paired Loop exists', () => {
    expect(findPairedLoopVertex(LOOP_END_A, BASE_NODES)).toBe(LOOP_A);
  });

  it('returns null for a non-loop node', () => {
    expect(findPairedLoopVertex(BODY_1, BASE_NODES)).toBeNull();
  });

  it('returns null when the paired node is missing from graph', () => {
    const orphanLoop: LoopHelperNode[] = [loopNode('orphan', 'missing-end')];
    expect(findPairedLoopVertex('orphan', orphanLoop)).toBeNull();
  });

  it('returns null for an unknown nodeId', () => {
    expect(findPairedLoopVertex('nonexistent', BASE_NODES)).toBeNull();
  });

  it('returns null for a Loop node with no endVertexId field', () => {
    const node: LoopHelperNode = { id: 'l', data: { componentId: 'core.loop' } };
    expect(findPairedLoopVertex('l', [node])).toBeNull();
  });
});

// ── isLoopPairVertex ──────────────────────────────────────────────────────────

describe('isLoopPairVertex', () => {
  it('returns true for a Loop node with its paired LoopEnd present', () => {
    expect(isLoopPairVertex(LOOP_A, BASE_NODES)).toBe(true);
  });

  it('returns true for a LoopEnd node with its paired Loop present', () => {
    expect(isLoopPairVertex(LOOP_END_A, BASE_NODES)).toBe(true);
  });

  it('returns false for a non-loop body node', () => {
    expect(isLoopPairVertex(BODY_1, BASE_NODES)).toBe(false);
  });
});

// ── countLoopBodyVertices ─────────────────────────────────────────────────────

describe('countLoopBodyVertices', () => {
  it('counts two body vertices in base chain', () => {
    expect(countLoopBodyVertices(LOOP_A, BASE_NODES, BASE_EDGES)).toBe(2);
  });

  it('returns 0 when loop is directly wired to loop-end (empty body)', () => {
    const edges = [{ source: LOOP_A, sourceHandle: 'item', target: LOOP_END_A }];
    const nodes = [loopNode(LOOP_A, LOOP_END_A), loopEndNode(LOOP_END_A, LOOP_A)];
    expect(countLoopBodyVertices(LOOP_A, nodes, edges)).toBe(0);
  });

  it('returns 0 when there are no edges at all', () => {
    expect(countLoopBodyVertices(LOOP_A, BASE_NODES, [])).toBe(0);
  });

  it('does not count Loop or LoopEnd themselves as body vertices', () => {
    const count = countLoopBodyVertices(LOOP_A, BASE_NODES, BASE_EDGES);
    // body-1 and body-2 only
    expect(count).toBe(2);
  });
});

// ── getLoopBodyVertexIds ──────────────────────────────────────────────────────

describe('loopBodyIds', () => {
  it('returns exactly the body vertex IDs', () => {
    const ids = loopBodyIds(BASE_NODES, BASE_EDGES).get(LOOP_A)!;
    expect(ids.size).toBe(2);
    expect(ids.has(BODY_1)).toBe(true);
    expect(ids.has(BODY_2)).toBe(true);
    expect(ids.has(LOOP_A)).toBe(false);
    expect(ids.has(LOOP_END_A)).toBe(false);
  });

  it('includes a side branch of the body, which the engine runs once per item, and not a step after the loop', () => {
    const nodes = [...BASE_NODES, bodyNode('side'), bodyNode('after')];
    const edges = [
      ...BASE_EDGES,
      { source: BODY_1, target: 'side' },
      { source: LOOP_A, sourceHandle: 'done', target: 'after', targetHandle: 'items' },
      { source: BODY_1, target: 'after', targetHandle: 'last' },
    ];
    expect([...loopBodyIds(nodes, edges).get(LOOP_A)!].sort()).toEqual([BODY_1, BODY_2, 'side']);
  });

  it('handles two nested chains independently', () => {
    // Outer: loopA → body1 → body2 → loopEndA
    // Inner (separate): loopB → body3 → loopEndB (no edges crossing)
    const LOOP_B = 'loop-b';
    const LOOP_END_B = 'loop-end-b';
    const BODY_3 = 'body-3';
    const nodes = [
      ...BASE_NODES,
      loopNode(LOOP_B, LOOP_END_B),
      loopEndNode(LOOP_END_B, LOOP_B),
      bodyNode(BODY_3),
    ];
    const edges = [
      ...BASE_EDGES,
      { source: LOOP_B, sourceHandle: 'item', target: BODY_3 },
      { source: BODY_3, target: LOOP_END_B },
    ];
    const outerIds = loopBodyIds(nodes, edges).get(LOOP_A)!;
    expect(outerIds.has(BODY_1)).toBe(true);
    expect(outerIds.has(BODY_2)).toBe(true);
    expect(outerIds.has(BODY_3)).toBe(false);

    const innerIds = loopBodyIds(nodes, edges).get(LOOP_B)!;
    expect(innerIds.has(BODY_3)).toBe(true);
    expect(innerIds.has(BODY_1)).toBe(false);
  });
});

describe('loopDepth', () => {
  it('counts no loop around a handler that a step outside starts too: one error is enough (web-908-06)', () => {
    const nodes = [...BASE_NODES, bodyNode('before'), bodyNode('handler')];
    const into = (kind?: FlowEdgeKindENUM) => [
      ...BASE_EDGES,
      { source: 'before', target: 'handler', targetHandle: 'first', data: { kind } },
      { source: BODY_1, target: 'handler', targetHandle: 'second', data: { kind } },
    ];
    expect(loopDepth('handler', nodes, into(FlowEdgeKindENUM.ERROR))).toBe(0);
    expect(loopDepth('handler', nodes, into())).toBe(1); // it needs both values
  });
});
