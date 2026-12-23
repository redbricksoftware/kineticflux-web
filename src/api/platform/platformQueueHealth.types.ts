// Re-export queue-health DTOs from the shared-dto subpath (per CLAUDE.md import
// discipline — never the root barrel, which loads NestJS in the browser).
import type { QueueHealthSnapshotDTO as Snapshot } from '@kineticflux/shared-dto/health/queueHealth.dto';

/** `unavailable` is missing from an older svc, and from a snapshot that it left in the cache. */
export type QueueHealthSnapshotDTO = Omit<Snapshot, 'unavailable'> & Partial<Pick<Snapshot, 'unavailable'>>;

export type {
  QueueDepthDTO,
  WorkerRowDTO,
  WorkerCurrentJobDTO,
  RecentFailureRowDTO,
  QueueHealthEventDTO,
  WorkerLivenessStateValue,
  QueueHealthEventTypeValue,
} from '@kineticflux/shared-dto/health/queueHealth.dto';
