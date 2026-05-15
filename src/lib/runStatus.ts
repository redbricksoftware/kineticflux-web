import type { RunEvent } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';
import type { VertexStatus } from '@/pages/FlowsCanvasPage/runs/runStatus';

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
