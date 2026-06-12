// Browser-safe re-export. Importing from the shared-dto root barrel
// transitively pulls NestJS/TypeORM and crashes Vite. Always use the
// public exports subpath (e.g. '@kineticflux/shared-dto/<feature>/<file>');
// never the root barrel, never /dist/... (the exports field rejects it post-ESM).
export type {
  ConnectorVendorHealthSnapshotDTO,
  VendorFailureRowDTO,
  VendorKpiDTO,
  ConnectorVendorRowDTO,
} from '@kineticflux/shared-dto/health/connectorVendorHealth.dto';
export { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/index';
