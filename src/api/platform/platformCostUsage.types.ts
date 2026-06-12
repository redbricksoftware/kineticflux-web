// web/src/api/platform/platformCostUsage.types.ts
//
// Browser-safe re-export. Importing from the shared-dto root barrel
// transitively pulls NestJS/TypeORM and crashes Vite. Always use the
// public exports subpath (e.g. '@kineticflux/shared-dto/<feature>/<file>');
// never the root barrel, never /dist/... (the exports field rejects it post-ESM).
export type {
  PlatformCostUsageSnapshotDTO,
  PlatformCostUsageKpiDTO,
  PlatformCostUsageOrgRowDTO,
} from '@kineticflux/shared-dto/cost/platformCostUsage.dto';
