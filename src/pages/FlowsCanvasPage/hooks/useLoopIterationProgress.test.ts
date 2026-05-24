import { describe, it, expect } from 'vitest';
import { deriveLoopProgress } from './useLoopIterationProgress';
import type { RunEvent } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';

const BASE_TS = '2026-05-24T00:00:00.000Z';

function makeStarted(loopVertexId: string, iterationIndex: number, iterationTotal: number): RunEvent {
  return {
    type: 'loop-iteration-started',
    category: 'terminal',
    runId: 'run-1',
    loopVertexId,
    iterationIndex,
    iterationTotal,
    ts: BASE_TS,
  };
}

function makeFinished(
  loopVertexId: string,
  iterationIndex: number,
  iterationTotal: number,
  status: 'BUILT' | 'FAILED' | 'CANCELLED' = 'BUILT',
): RunEvent {
  return {
    type: 'loop-iteration-finished',
    category: 'terminal',
    runId: 'run-1',
    loopVertexId,
    iterationIndex,
    iterationTotal,
    status,
    ts: BASE_TS,
  };
}

describe('deriveLoopProgress', () => {
  it('returns empty map for empty events', () => {
    const result = deriveLoopProgress([]);
    expect(result.size).toBe(0);
  });

  it('tracks two started iterations with total 5 as not finished', () => {
    const events: RunEvent[] = [
      makeStarted('loop-vertex-1', 0, 5),
      makeStarted('loop-vertex-1', 1, 5),
    ];
    const result = deriveLoopProgress(events);
    expect(result.size).toBe(1);
    const progress = result.get('loop-vertex-1');
    expect(progress).toBeDefined();
    expect(progress?.current).toBe(2);
    expect(progress?.total).toBe(5);
    expect(progress?.finished).toBe(false);
  });

  it('marks finished when all iterations have finished events', () => {
    const events: RunEvent[] = [
      makeStarted('loop-vertex-1', 0, 3),
      makeStarted('loop-vertex-1', 1, 3),
      makeStarted('loop-vertex-1', 2, 3),
      makeFinished('loop-vertex-1', 0, 3),
      makeFinished('loop-vertex-1', 1, 3),
      makeFinished('loop-vertex-1', 2, 3),
    ];
    const result = deriveLoopProgress(events);
    const progress = result.get('loop-vertex-1');
    expect(progress?.current).toBe(3);
    expect(progress?.total).toBe(3);
    expect(progress?.finished).toBe(true);
  });

  it('tracks multiple independent loops separately', () => {
    const events: RunEvent[] = [
      makeStarted('loop-a', 0, 4),
      makeStarted('loop-a', 1, 4),
      makeStarted('loop-b', 0, 2),
      makeFinished('loop-b', 0, 2),
      makeFinished('loop-b', 1, 2),
    ];
    // loop-b has 2 started (from loop-iteration-finished carrying the loopVertexId)
    // but only 1 started event — let's use only started events for current count
    const result = deriveLoopProgress(events);
    const a = result.get('loop-a');
    const b = result.get('loop-b');

    expect(a?.current).toBe(2);
    expect(a?.total).toBe(4);
    expect(a?.finished).toBe(false);

    // loop-b: 1 started, 2 finished — finished count >= total, so finished: true
    expect(b?.total).toBe(2);
    expect(b?.finished).toBe(true);
  });

  it('ignores non-loop events', () => {
    const events: RunEvent[] = [
      { type: 'run-started', category: 'terminal', runId: 'run-1', ts: BASE_TS },
      { type: 'vertex-started', category: 'terminal', runId: 'run-1', vertexId: 'v1', ts: BASE_TS },
      makeStarted('loop-x', 0, 10),
    ];
    const result = deriveLoopProgress(events);
    expect(result.size).toBe(1);
    expect(result.get('loop-x')?.current).toBe(1);
  });
});
