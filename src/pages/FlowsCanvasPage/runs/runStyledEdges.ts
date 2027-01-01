import type { CSSProperties } from 'react';
import type { Edge } from '@xyflow/react';
import { FlowEdgeKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { VertexStatus } from '@/lib/runStatus';

// Returns base style for an edge based on its kind (DATA vs ERROR).
// Error edges are dashed red by default; DATA edges have no base style override.
function baseEdgeStyle(edge: Edge): CSSProperties {
  const kind = (edge.data as Record<string, unknown> | undefined)?.kind;
  if (kind === FlowEdgeKindENUM.ERROR) {
    return { stroke: '#ef4444', strokeDasharray: '6 4', opacity: 0.6 };
  }
  return {};
}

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
      return { stroke: '#64748b', strokeWidth: 2 }; // slate-500
    case 'skipped':
      return { stroke: '#9ca3af', strokeDasharray: '6 4' }; // gray-400 dashed
    case 'cached':
      // WEB-ARCH-002: a cached vertex DID receive data (reused from a prior
      // run) — style it as "data flowed", distinct from building's blue-500.
      // blue-400 matches RunInspectCanvas's CACHED color for the read-only
      // snapshot canvas.
      return { stroke: '#60a5fa', strokeWidth: 2 }; // blue-400
    default:
      return {};
  }
}

// Maps a vertex-status map to a styled-edges array. Pure so it's trivially
// testable; callers memoize at the React boundary. The style comes only from the
// kind of the edge and the run: one that an edge brings along is left out, for
// it is the look of an earlier run that was once saved with the flow.
export function applyRunStyledEdges(edges: ReadonlyArray<Edge>, vertexStatus: ReadonlyMap<string, VertexStatus>): Edge[] {
  return edges.map((e) => {
    const kind = (e.data as Record<string, unknown> | undefined)?.kind;
    const isErrorEdge = kind === FlowEdgeKindENUM.ERROR;
    const targetStatus = vertexStatus.get(e.target);
    const base = baseEdgeStyle(e);

    let runOverlay: CSSProperties;
    if (isErrorEdge) {
      // Error edges: active (solid red) when target is building or built,
      // dimmed (gray) when skipped/failed/cancelled, default dashed red otherwise.
      switch (targetStatus) {
        case 'building':
        case 'built':
          runOverlay = { stroke: '#ef4444', strokeDasharray: undefined, strokeWidth: 2, opacity: 1 };
          break;
        case 'skipped':
        case 'failed':
        case 'failed-handled':
        case 'cancelled':
          runOverlay = { stroke: '#9ca3af', opacity: 0.3 };
          break;
        default:
          runOverlay = {};
      }
    } else {
      runOverlay = edgeStyleForRun(targetStatus);
    }

    const prevStyle = e.style ?? {};
    const nextStyle: CSSProperties = { ...base, ...runOverlay };
    const prevKeys = Object.keys(prevStyle) as (keyof CSSProperties)[];
    const nextKeys = Object.keys(nextStyle) as (keyof CSSProperties)[];
    if (
      prevKeys.length === nextKeys.length &&
      nextKeys.every((k) => prevStyle[k] === nextStyle[k])
    ) {
      return e;
    }
    return { ...e, style: nextKeys.length > 0 ? nextStyle : undefined };
  });
}

/** The edges as a flow keeps them: how a run has coloured them is no part of it. */
export const withoutRunStyle = (edges: ReadonlyArray<Edge>): Edge[] => edges.map(({ style: _ofRun, ...edge }) => edge);
