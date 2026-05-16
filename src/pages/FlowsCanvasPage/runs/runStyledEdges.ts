import type { CSSProperties } from 'react';
import type { Edge } from '@xyflow/react';
import type { VertexStatus } from './runStatus';

// Returns a style overlay reflecting whether the edge carried data this run.
// We key off the TARGET vertex's status because the edge represents data flow
// into that vertex — i.e. if the target built, the edge carried data; if it
// failed, the edge surfaces the upstream failure visually. Source-side states
// (e.g. source built but target still pending) don't change the style.
//
// Returns an empty object when the target has no known status (pending/idle),
// so the canvas falls back to ReactFlow's default grey.
export function edgeStyleForRun(targetStatus: VertexStatus | undefined): CSSProperties {
  switch (targetStatus) {
    case 'built':
      return { stroke: '#10b981', strokeWidth: 2 }; // emerald-500
    case 'failed':
    case 'failed-handled':
      return { stroke: '#ef4444', strokeWidth: 2 }; // red-500
    case 'building':
      return { stroke: '#3b82f6', strokeWidth: 2 }; // blue-500
    case 'cancelled':
      return { stroke: '#f59e0b', strokeWidth: 2 }; // amber-500
    case 'skipped':
      return { stroke: '#9ca3af', strokeDasharray: '6 4' }; // gray-400 dashed
    default:
      return {};
  }
}

// Maps a vertex-status map to a styled-edges array. Pure so it's trivially
// testable; callers memoize at the React boundary.
export function applyRunStyledEdges(edges: ReadonlyArray<Edge>, vertexStatus: ReadonlyMap<string, VertexStatus>): Edge[] {
  return edges.map((e) => {
    const targetStatus = vertexStatus.get(e.target);
    const overlay = edgeStyleForRun(targetStatus);
    // Spread original style FIRST so the run-state overlay wins (so toggling
    // a run flips colors even when the saved edge had a custom static color).
    return { ...e, style: { ...(e.style ?? {}), ...overlay } };
  });
}
