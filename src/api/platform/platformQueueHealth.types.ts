// Re-export queue-health DTOs from the shared-dto subpath (per CLAUDE.md import
// discipline — never the root barrel, which loads NestJS in the browser).
export type {
  QueueHealthSnapshotDTO,
  QueueDepthDTO,
  WorkerRowDTO,
  WorkerCurrentJobDTO,
  RecentFailureRowDTO,
  QueueHealthEventDTO,
  WorkerLivenessStateValue,
  QueueHealthEventTypeValue,
} from '@kineticflux/shared-dto/dist/health/queueHealth.dto';
