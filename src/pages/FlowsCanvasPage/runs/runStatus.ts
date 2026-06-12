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
