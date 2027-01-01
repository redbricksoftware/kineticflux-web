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
  'pending', 'building', 'built', 'failed', 'failed-handled', 'cancelled', 'skipped', 'cached',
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
  cancelled: 'border-slate-400 dark:border-slate-500',
  skipped: 'border-zinc-400',
  // WEB-ARCH-002: mirrors the RunInspectPage snapshot convention
  // (VertexResultStatusENUM.CACHED -> 'border-blue-400' in
  // ReadOnlyComponentNode.tsx) so a live-run reused vertex and a
  // post-run-snapshot reused vertex read the same visually.
  cached: 'border-blue-400',
};

/**
 * Default per-event-type status. `vertex-skipped` defaults to the generic
 * 'skipped' here, but the reducer (useRunEvents.ts) overrides it to 'cached'
 * when `reason === 'reused-from-prior-run'` (WEB-ARCH-002) — that split can't
 * be expressed in this event-type-keyed table since it depends on the
 * event's `reason` field, not its `type`.
 */
export const VERTEX_STATUS_BY_EVENT: Partial<Record<RunEvent['type'], VertexStatus>> = {
  'vertex-started': 'building',
  'vertex-built': 'built',
  'vertex-failed': 'failed',
  'vertex-failed-handled': 'failed-handled',
  'vertex-cancelled': 'cancelled',
  'vertex-skipped': 'skipped',
};
