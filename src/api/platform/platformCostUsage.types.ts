// web/src/api/platform/platformCostUsage.types.ts
//
// Browser-safe re-export. Importing from the shared-dto root barrel
// transitively pulls NestJS/TypeORM and crashes Vite. Always go through
// the dist subpath.
export type {
  PlatformCostUsageSnapshotDTO,
  PlatformCostUsageKpiDTO,
  PlatformCostUsageOrgRowDTO,
} from '@kineticflux/shared-dto/dist/cost/platformCostUsage.dto';
