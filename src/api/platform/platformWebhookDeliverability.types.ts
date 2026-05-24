// Browser-safe re-export. Importing from the shared-dto root barrel
// transitively pulls NestJS/TypeORM and crashes Vite. Always go through
// the dist subpath. Enum runtime values live in dist/shared/enums.
export type {
  InboundKpiDTO,
  InboundRollupBucketDTO,
  OutboundDlqRowDTO,
  VendorRowDTO,
  WebhookDeliverabilitySnapshotDTO,
} from '@kineticflux/shared-dto/dist/health/webhookDeliverability.dto';
export { WebhookDeliveryResultENUM } from '@kineticflux/shared-dto/dist/shared/enums';
