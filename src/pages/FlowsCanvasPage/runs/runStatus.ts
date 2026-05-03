export const VERTEX_STATUSES = [
  'pending', 'building', 'built', 'failed', 'failed-handled', 'cancelled', 'skipped',
] as const;
export type VertexStatus = typeof VERTEX_STATUSES[number];

export const RUN_STATUSES = [
  'idle', 'running', 'succeeded', 'failed', 'cancelled', 'timed_out',
] as const;
export type RunStatus = typeof RUN_STATUSES[number];
