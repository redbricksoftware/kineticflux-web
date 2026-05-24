// Browser-safe re-export. Importing from the shared-dto root barrel
// transitively pulls NestJS/TypeORM and crashes Vite. Always go through
// the dist subpath. Enum runtime values live in dist/shared/enums.
export type {
  ConnectorVendorHealthSnapshotDTO,
  VendorFailureRowDTO,
  VendorKpiDTO,
  ConnectorVendorRowDTO,
} from '@kineticflux/shared-dto/dist/health/connectorVendorHealth.dto';
export { VertexResultStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
