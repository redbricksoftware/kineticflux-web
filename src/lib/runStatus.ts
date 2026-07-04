import type { RunEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';

/**
 * Client-side run/vertex status vocabulary for the SSE run-event stream.
 *
 * Single home of the browser-side status model (WEB-ARCH-001: previously the
 * type lived under pages/FlowsCanvasPage/runs/, which made the shared api/
 * layer import from the canvas page). Distinct from `@/api/runs/runStatus`,
 * which holds helpers over the server-side `RunStatusENUM` persisted on
 * FlowRun rows.
 */
export const VERTEX_STATUSES = [
  'pending', 'building', 'built', 'failed', 'failed-handled', 'cancelled', 'skipped',
] as const;
export type VertexStatus = typeof VERTEX_STATUSES[number];

export const RUN_STATUSES = [
  'idle', 'running', 'succeeded', 'failed', 'cancelled', 'timed_out',
] as const;
export type RunStatus = typeof RUN_STATUSES[number];

/**
 * Canvas-side terminal run statuses (derived from RunStatus rather than
 * duplicating a literal Set in each consumer — web-19-F2 fix).
 */
export const CANVAS_TERMINAL_RUN_STATUSES: ReadonlySet<RunStatus> = new Set<RunStatus>([
  'succeeded', 'failed', 'cancelled', 'timed_out',
]);

export const STATUS_BORDER: Record<VertexStatus, string> = {
  pending: 'border-zinc-300',
  building: 'border-yellow-500',
  built: 'border-green-500',
  failed: 'border-red-500',
  'failed-handled': 'border-orange-500',
  cancelled: 'border-red-900',
  skipped: 'border-zinc-400',
};

export const VERTEX_STATUS_BY_EVENT: Partial<Record<RunEvent['type'], VertexStatus>> = {
  'vertex-started': 'building',
  'vertex-built': 'built',
  'vertex-failed': 'failed',
  'vertex-failed-handled': 'failed-handled',
  'vertex-cancelled': 'cancelled',
  'vertex-skipped': 'skipped',
};
