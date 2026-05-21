// Re-export health DTOs from the shared-dto subpath (per CLAUDE.md import
// discipline — never the root barrel, which loads NestJS in the browser).
import type { HealthEntitySnapshotDTO } from '@kineticflux/shared-dto/dist/platform/healthEntitySnapshot.dto';
import type { HealthTransitionDTO } from '@kineticflux/shared-dto/dist/platform/healthTransition.dto';
import type { PlatformHealthSnapshotDTO } from '@kineticflux/shared-dto/dist/platform/platformHealth.dto';

export type { HealthEntitySnapshotDTO, HealthTransitionDTO, PlatformHealthSnapshotDTO };
