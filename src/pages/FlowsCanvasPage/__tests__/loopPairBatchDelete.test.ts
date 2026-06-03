/**
 * Finding #2 — Loop/LoopEnd delete-pair invariant over the WHOLE change set.
 *
 * Previously the guard only fired when `changes.length === 1`; box-selecting
 * a Loop + another node and pressing Delete sent two remove changes and the
 * guard was skipped, orphaning the LoopEnd.
 *
 * This test suite verifies the logic used in FlowsCanvasPage.onNodesChange to
 * decide whether to intercept the batch and show the confirm dialog. The logic
 * is:
 *   1. Collect all 'remove' changes in the batch.
 *   2. For each removed node, check if it has a Loop/LoopEnd partner.
 *   3. If the partner is NOT also in the remove batch, intercept (show dialog).
 *   4. If BOTH members of the pair are in the batch, let it proceed without
 *      the dialog.
 */
import { describe, it, expect } from 'vitest';
import { findPairedLoopVertex } from '../loopHelpers';
import type { LoopHelperNode } from '../loopHelpers';

type RemoveChange = { type: 'remove'; id: string };

/**
 * Mirrors the batch-delete interception logic in FlowsCanvasPage.onNodesChange
 * (finding #2 fix).  Returns true when the batch contains a Loop or LoopEnd
 * whose partner is NOT also in the batch — i.e., the dialog must be shown.
 */
function batchRequiresConfirm(
  removeChanges: RemoveChange[],
  nodes: LoopHelperNode[],
): boolean {
  const deletedIds = new Set(removeChanges.map((c) => c.id));
  for (const rc of removeChanges) {
    const pairedId = findPairedLoopVertex(rc.id, nodes);
    if (pairedId !== null && !deletedIds.has(pairedId)) {
      return true;
    }
  }
  return false;
}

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
    const changes: RemoveChange[] = [{ type: 'remove', id: LOOP }];
    expect(batchRequiresConfirm(changes, NODES)).toBe(true);
  });

  it('single-change: intercepts when only the LoopEnd is removed', () => {
    const changes: RemoveChange[] = [{ type: 'remove', id: LOOP_END }];
    expect(batchRequiresConfirm(changes, NODES)).toBe(true);
  });

  it('batch: intercepts when Loop + non-loop node are removed together (bug scenario)', () => {
    // Box-select Loop + OTHER → sends two removes.  Old guard checked
    // `changes.length === 1` so this slipped through, orphaning the LoopEnd.
    const changes: RemoveChange[] = [
      { type: 'remove', id: LOOP },
      { type: 'remove', id: OTHER },
    ];
    expect(batchRequiresConfirm(changes, NODES)).toBe(true);
  });

  it('batch: does NOT intercept when both Loop AND LoopEnd are removed together', () => {
    // Box-select only the Loop + LoopEnd — both members present, no orphan.
    const changes: RemoveChange[] = [
      { type: 'remove', id: LOOP },
      { type: 'remove', id: LOOP_END },
    ];
    expect(batchRequiresConfirm(changes, NODES)).toBe(false);
  });

  it('no loop nodes: does not intercept plain non-loop removals', () => {
    const changes: RemoveChange[] = [{ type: 'remove', id: OTHER }];
    expect(batchRequiresConfirm(changes, NODES)).toBe(false);
  });

  it('batch of non-loop nodes: does not intercept', () => {
    const OTHER2 = 'other-2';
    const nodes = [...NODES, bodyNode(OTHER2)];
    const changes: RemoveChange[] = [
      { type: 'remove', id: OTHER },
      { type: 'remove', id: OTHER2 },
    ];
    expect(batchRequiresConfirm(changes, nodes)).toBe(false);
  });
});
