/**
 * Finding #2 — Loop/LoopEnd delete-pair invariant over the WHOLE change set.
 *
 * Previously the guard only fired when `changes.length === 1`; box-selecting
 * a Loop + another node and pressing Delete sent two remove changes and the
 * guard was skipped, orphaning the LoopEnd.
 *
 * Tests exercise the REAL `missingLoopPartners` predicate exported from
 * loopHelpers (web-20-F4: test must not reimplement the logic it is guarding).
 */
import { describe, it, expect } from 'vitest';
import { missingLoopPartners } from '../loopHelpers';
import type { LoopHelperNode } from '../loopHelpers';

// ── Fixtures ─────────────────────────────────────────────────────────────────

function loopNode(id: string, endVertexId: string): LoopHelperNode {
  return { id, data: { componentId: 'core.loop', endVertexId } };
}

function loopEndNode(id: string, loopId: string): LoopHelperNode {
  return { id, data: { componentId: 'core.loop-end', loopId } };
}

function bodyNode(id: string): LoopHelperNode {
  return { id, data: { componentId: 'generic.http_request' } };
}

const LOOP = 'loop-1';
const LOOP_END = 'loop-end-1';
const OTHER = 'other-1';

const NODES: LoopHelperNode[] = [
  loopNode(LOOP, LOOP_END),
  loopEndNode(LOOP_END, LOOP),
  bodyNode(OTHER),
];

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('loop-pair batch delete invariant (finding #2)', () => {
  it('single-change: intercepts when only the Loop is removed', () => {
    expect(missingLoopPartners(new Set([LOOP]), NODES)).toEqual([{ id: LOOP_END, of: LOOP }]);
  });

  it('single-change: intercepts when only the LoopEnd is removed', () => {
    expect(missingLoopPartners(new Set([LOOP_END]), NODES)).toEqual([{ id: LOOP, of: LOOP_END }]);
  });

  it('batch: intercepts when Loop + non-loop node are removed together (bug scenario)', () => {
    // Box-select Loop + OTHER → sends two removes.  Old guard checked
    // `changes.length === 1` so this slipped through, orphaning the LoopEnd.
    expect(missingLoopPartners(new Set([LOOP, OTHER]), NODES)).toEqual([{ id: LOOP_END, of: LOOP }]);
  });

  it('batch: does NOT intercept when both Loop AND LoopEnd are removed together', () => {
    // Box-select only the Loop + LoopEnd — both members present, no orphan.
    expect(missingLoopPartners(new Set([LOOP, LOOP_END]), NODES)).toEqual([]);
  });

  it('no loop nodes: does not intercept plain non-loop removals', () => {
    expect(missingLoopPartners(new Set([OTHER]), NODES)).toEqual([]);
  });

  it('batch of non-loop nodes: does not intercept', () => {
    const OTHER2 = 'other-2';
    const nodes = [...NODES, bodyNode(OTHER2)];
    expect(missingLoopPartners(new Set([OTHER, OTHER2]), nodes)).toEqual([]);
  });
});
