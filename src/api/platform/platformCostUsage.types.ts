// web/src/api/platform/platformCostUsage.types.ts
//
// Browser-safe re-export. Importing from the shared-dto root barrel
// transitively pulls NestJS/TypeORM and crashes Vite. Always use the
// public exports subpath (e.g. '@kineticflux/shared-dto/<feature>/<file>');
// never the root barrel, never /dist/... (the exports field rejects it post-ESM).
import type { PlatformCostUsageKpiDTO, PlatformCostUsageOrgRowDTO as OrgRow, PlatformCostUsageSnapshotDTO as Snapshot } from '@kineticflux/shared-dto/cost/platformCostUsage.dto';

export type { PlatformCostUsageKpiDTO };

/** The counts are in shared-dto from 0.0.327 on; an older svc does not send them. */
export type PlatformCostUsageOrgRowDTO = OrgRow & { unknownCostEventCount24h?: string; unknownCostEventCount7d?: string };
export type PlatformCostUsageSnapshotDTO = Omit<Snapshot, 'orgs' | 'topSpenders'> & Record<'orgs' | 'topSpenders', PlatformCostUsageOrgRowDTO[]>;
