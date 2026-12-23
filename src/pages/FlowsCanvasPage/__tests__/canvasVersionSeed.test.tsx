/**
 * WEB-BUG-0XX — the canvas must not lose unsaved work when the flow's resolved
 * version id moves for any reason other than the user asking for it.
 *
 * These exercise the real `useCanvasVersionSeed` hook (not a mirror of its
 * effect), driven the way FlowsCanvasPage drives it: a `flow` object from the
 * query cache that gets replaced whenever anything invalidates the flow query.
 *
 * Plan: meta/todo_and_plans/2026-08-03-canvas-reseed-unsaved-work-loss.md
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { useEffect, useState } from 'react';
import type { Edge, Node } from '@xyflow/react';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import { markReseedIntent, resetReseedIntents } from '@/lib/canvasReseedIntent';
import {
  decideVersionSeed,
  useCanvasVersionSeed,
  type UseCanvasVersionSeedResult,
} from '../useCanvasVersionSeed';

const FLOW_ID = 'flow-1';

function graphWith(nodeId: string): FlowGraph {
  return {
    nodes: [{ id: nodeId, position: { x: 0, y: 0 }, data: {} }],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  } as unknown as FlowGraph;
}

const GRAPH_V1 = graphWith('theirs-v1');
const GRAPH_V2 = graphWith('theirs-v2');
const GRAPH_V3 = graphWith('theirs-v3');

/** A flow query result whose draft pointer is at `versionId`. */
function flowAt(versionId: string, graph: FlowGraph) {
  return {
    draftVersionId: versionId,
    draftVersion: {
      flowVersionId: versionId,
      data: graph,
      versionNumber: Number(versionId.replace(/\D/g, '')) || 1,
      createdByUserId: 'user-ada',
      createdByName: 'Ada Lovelace',
      createdAt: '2026-08-03T12:00:00.000Z',
    },
    publishedVersion: null,
  };
}

interface Captured {
  nodes: Node[];
  edges: Edge[];
  dirty: boolean;
  seed: UseCanvasVersionSeedResult;
  setNodes: (nodes: Node[]) => void;
  setDirty: (dirty: boolean) => void;
}

/** The harness's latest committed state, republished after every commit. */
let latest!: Captured;

function Harness({
  flow,
  versionId,
  flowId = FLOW_ID,
}: {
  flow: ReturnType<typeof flowAt> | undefined;
  versionId: string | null;
  flowId?: string;
}) {
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [dirty, setDirty] = useState(false);
  const seed = useCanvasVersionSeed({
    flowId,
    flow,
    draftVersionId: versionId,
    publishedVersionId: null,
    dirty,
    setNodes,
    setEdges,
    setDirty,
  });
  // Published from an effect, not during render: the hook's own effects can
  // trigger another commit, and this must reflect the last one.
  useEffect(() => {
    latest = { nodes, edges, dirty, seed, setNodes, setDirty };
  }, [nodes, edges, dirty, seed]);
  return null;
}

function renderAt(versionId: string, graph: FlowGraph) {
  const view = render(<Harness flow={flowAt(versionId, graph)} versionId={versionId} />);
  return {
    ...view,
    /** Push a fresh query result, exactly like a refetch landing. */
    arrive(nextVersionId: string, nextGraph: FlowGraph) {
      view.rerender(<Harness flow={flowAt(nextVersionId, nextGraph)} versionId={nextVersionId} />);
    },
    /** Navigate to a different flow — FlowsCanvasInner is not keyed by flowId. */
    switchFlow(nextFlowId: string, nextVersionId: string, nextGraph: FlowGraph) {
      view.rerender(
        <Harness flow={flowAt(nextVersionId, nextGraph)} versionId={nextVersionId} flowId={nextFlowId} />,
      );
    },
  };
}

/** The user drags a node — local edits the server has never seen. */
function editLocally() {
  act(() => {
    latest.setNodes([{ id: 'mine', position: { x: 10, y: 10 }, data: {} } as Node]);
    latest.setDirty(true);
  });
}

const nodeIds = () => latest.nodes.map((n) => n.id);

describe('useCanvasVersionSeed', () => {
  beforeEach(() => resetReseedIntents());

  it('seeds the canvas on first load', () => {
    renderAt('v1', GRAPH_V1);
    expect(nodeIds()).toEqual(['theirs-v1']);
    expect(latest.dirty).toBe(false);
  });

  it('ignores a refetch that leaves the version pointer where it was', () => {
    const view = renderAt('v1', GRAPH_V1);
    editLocally();
    // A lock toggle refetches and returns the same version — most refetches do.
    view.arrive('v1', GRAPH_V1);
    expect(nodeIds()).toEqual(['mine']);
    expect(latest.seed.incomingConflict).toBeNull();
  });

  it('does NOT replace an edited canvas when another editor\'s version arrives (regression)', () => {
    // The reported bug: A edits without saving, B saves, A toggles their own
    // edit lock, the refetch returns B's draftVersionId, and A's whole graph is
    // silently replaced by B's.
    const view = renderAt('v1', GRAPH_V1);
    editLocally();

    view.arrive('v2', GRAPH_V2);

    expect(nodeIds()).toEqual(['mine']);
    expect(latest.dirty).toBe(true);
    expect(latest.seed.incomingConflict).toEqual({
      code: 'FLOW_VERSION_STALE',
      currentVersionId: 'v2',
      currentVersionNumber: 2,
      updatedByUserId: 'user-ada',
      updatedByName: 'Ada Lovelace',
      updatedAt: '2026-08-03T12:00:00.000Z',
    });
  });

  // The assistant shows its steps before svc saves them (web-912-01).
  it('takes the version that svc saves of a graph the user has gone on editing, and no other', () => {
    const view = renderAt('v1', GRAPH_V1);
    const { nodes, ...rest } = GRAPH_V2;
    act(() => latest.seed.markShownUnsaved({ ...rest, nodes })); // the keys come back in another order
    editLocally();
    view.arrive('v2', GRAPH_V2);
    expect(nodeIds()).toEqual(['mine']);
    expect(latest.dirty).toBe(true);
    expect(latest.seed.incomingConflict).toBeNull();
    expect(latest.seed.savedVersionIdRef.current).toBe('v2');

    view.arrive('v3', GRAPH_V3);
    expect(latest.seed.incomingConflict).toMatchObject({ currentVersionId: 'v3' });
    expect(latest.seed.savedVersionIdRef.current).toBe('v2');
  });

  it('does not take it for the base of edits that were saved in between', () => {
    const view = renderAt('v1', GRAPH_V1);
    act(() => {
      latest.seed.markShownUnsaved(GRAPH_V2);
      latest.seed.markSaved('v3');
    });
    editLocally();
    view.arrive('v2', GRAPH_V2);
    expect(latest.seed.incomingConflict).toMatchObject({ currentVersionId: 'v2' });
  });

  it('keeps the save token at the version on screen, so the next save still 409s', () => {
    const view = renderAt('v1', GRAPH_V1);
    editLocally();
    view.arrive('v2', GRAPH_V2);
    // Advancing this to v2 would let the next save overwrite the version we
    // just declined to load — silently, and without the user choosing to.
    expect(latest.seed.savedVersionIdRef.current).toBe('v1');
  });

  it('NEGATIVE CONTROL: an explicit revert still replaces the canvas while dirty', () => {
    // Revert exists to throw away unsaved edits. If this stops working the fix
    // above has over-corrected.
    const view = renderAt('v1', GRAPH_V1);
    editLocally();

    markReseedIntent(FLOW_ID, 'v2', 'revert');
    view.arrive('v2', GRAPH_V2);

    expect(nodeIds()).toEqual(['theirs-v2']);
    expect(latest.dirty).toBe(false);
    expect(latest.seed.incomingConflict).toBeNull();
    expect(latest.seed.savedVersionIdRef.current).toBe('v2');
  });

  it('does not let a declaration for one version authorize a different one', () => {
    const view = renderAt('v1', GRAPH_V1);
    editLocally();

    // Revert to v9 is in flight; v2 (another editor's save) lands first.
    markReseedIntent(FLOW_ID, 'v9', 'revert');
    view.arrive('v2', GRAPH_V2);

    expect(nodeIds()).toEqual(['mine']);
    expect(latest.seed.incomingConflict?.currentVersionId).toBe('v2');
  });

  it('reseeds freely when the canvas is clean — there is nothing to lose', () => {
    const view = renderAt('v1', GRAPH_V1);
    view.arrive('v2', GRAPH_V2);
    expect(nodeIds()).toEqual(['theirs-v2']);
    expect(latest.seed.incomingConflict).toBeNull();
  });

  it('does not re-raise the same conflict on every subsequent refetch', () => {
    const view = renderAt('v1', GRAPH_V1);
    editLocally();
    view.arrive('v2', GRAPH_V2);
    act(() => latest.seed.keepEditing());
    expect(latest.seed.incomingConflict).toBeNull();

    // Another lock toggle, same version still on the server.
    view.arrive('v2', GRAPH_V2);
    expect(latest.seed.incomingConflict).toBeNull();
    expect(nodeIds()).toEqual(['mine']);
  });

  it('raises again when a THIRD version arrives after the first was dismissed', () => {
    const view = renderAt('v1', GRAPH_V1);
    editLocally();
    view.arrive('v2', GRAPH_V2);
    act(() => latest.seed.keepEditing());

    view.arrive('v3', GRAPH_V3);
    expect(latest.seed.incomingConflict?.currentVersionId).toBe('v3');
    expect(nodeIds()).toEqual(['mine']);
  });

  it('loadTheirs applies their graph without needing a refetch', () => {
    const view = renderAt('v1', GRAPH_V1);
    editLocally();
    view.arrive('v2', GRAPH_V2);

    act(() => latest.seed.loadTheirs());

    expect(nodeIds()).toEqual(['theirs-v2']);
    expect(latest.dirty).toBe(false);
    expect(latest.seed.incomingConflict).toBeNull();
    expect(latest.seed.savedVersionIdRef.current).toBe('v2');
  });

  it('loads a different flow instead of treating it as their version arriving', () => {
    // The canvas is not remounted per flow, so its refs survive the navigation.
    // Opening flow B must not read as flow A's version moving under the editor
    // — even though the unsaved-changes guard lets the user through while dirty.
    const view = renderAt('v1', GRAPH_V1);
    editLocally();

    view.switchFlow('flow-2', 'other-v1', GRAPH_V3);

    expect(nodeIds()).toEqual(['theirs-v3']);
    expect(latest.seed.incomingConflict).toBeNull();
    expect(latest.seed.savedVersionIdRef.current).toBe('other-v1');
  });

  it('markSaved keeps the post-save refetch from looking like someone else\'s change', () => {
    // Save succeeds (server is now at v2), the user immediately edits again,
    // then useUpdateFlow's invalidation lands. The canvas already shows v2's
    // graph — this must be a no-op, not a conflict and not a clobber.
    const view = renderAt('v1', GRAPH_V1);
    act(() => latest.seed.markSaved('v2'));
    editLocally();

    view.arrive('v2', GRAPH_V2);

    expect(nodeIds()).toEqual(['mine']);
    expect(latest.seed.incomingConflict).toBeNull();
  });
});

describe('decideVersionSeed', () => {
  const base = {
    incomingVersionId: 'v2' as string | null,
    lastSeededVersionId: 'v1' as string | null | undefined,
    intent: null,
    dirty: false,
    conflictNotifiedVersionId: undefined,
  } as const;

  it('seeds the first load even though there is no intent', () => {
    expect(decideVersionSeed({ ...base, lastSeededVersionId: undefined, dirty: true })).toBe('seed');
  });

  it('ranks an explicit intent above the dirty guard', () => {
    expect(decideVersionSeed({ ...base, intent: 'revert', dirty: true })).toBe('seed');
  });

  it('ranks the dirty guard above everything else', () => {
    expect(decideVersionSeed({ ...base, dirty: true })).toBe('conflict');
  });

  it('never raises a conflict it cannot name a version for', () => {
    expect(decideVersionSeed({ ...base, incomingVersionId: null, dirty: true })).toBe('skip');
  });

  it('treats a null seeded version as a real value, not "never seeded"', () => {
    // A flow with no version rows seeds `null`; a later real id must still seed.
    expect(decideVersionSeed({ ...base, lastSeededVersionId: null })).toBe('seed');
    expect(decideVersionSeed({ ...base, incomingVersionId: null, lastSeededVersionId: null })).toBe('skip');
  });
});
