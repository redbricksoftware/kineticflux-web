import { useMemo } from 'react';
import type { RunEvent } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';

export interface LoopProgress {
  /** Count of started iterations seen so far. */
  current: number;
  /** Total iterations expected (from iterationTotal field). */
  total: number;
  /** True when finished count has reached total. */
  finished: boolean;
}

/**
 * Derives a Map of loop progress from an array of RunEvent objects.
 * Scans for `loop-iteration-started` and `loop-iteration-finished` events,
 * tracking per-loopVertexId counters.
 */
export function deriveLoopProgress(events: ReadonlyArray<RunEvent>): Map<string, LoopProgress> {
  const startedCounts = new Map<string, { count: number; total: number }>();
  const finishedCounts = new Map<string, number>();

  for (const event of events) {
    if (event.type === 'loop-iteration-started') {
      const existing = startedCounts.get(event.loopVertexId);
      startedCounts.set(event.loopVertexId, {
        count: (existing?.count ?? 0) + 1,
        total: event.iterationTotal,
      });
    } else if (event.type === 'loop-iteration-finished') {
      // Ensure the loopVertexId is registered even if we only saw finished events
      if (!startedCounts.has(event.loopVertexId)) {
        startedCounts.set(event.loopVertexId, { count: 0, total: event.iterationTotal });
      }
      finishedCounts.set(event.loopVertexId, (finishedCounts.get(event.loopVertexId) ?? 0) + 1);
    }
  }

  const result = new Map<string, LoopProgress>();
  for (const [loopVertexId, { count, total }] of startedCounts) {
    const finishedCount = finishedCounts.get(loopVertexId) ?? 0;
    result.set(loopVertexId, {
      current: count,
      total,
      finished: finishedCount >= total,
    });
  }
  return result;
}

/**
 * React hook that derives loop iteration progress from a live SSE event stream.
 * Memoized on the events reference.
 */
export function useLoopIterationProgress(
  events: ReadonlyArray<RunEvent>,
): ReadonlyMap<string, LoopProgress> {
  return useMemo(() => deriveLoopProgress(events), [events]);
}
