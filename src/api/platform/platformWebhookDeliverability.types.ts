// Browser-safe re-export. Importing from the shared-dto root barrel
// transitively pulls NestJS/TypeORM and crashes Vite. Always use the
// public exports subpath (e.g. '@kineticflux/shared-dto/<feature>/<file>');
// never the root barrel, never /dist/... (the exports field rejects it post-ESM).
export type {
  InboundKpiDTO,
  InboundRollupBucketDTO,
  OutboundDlqRowDTO,
  VendorRowDTO,
  WebhookDeliverabilitySnapshotDTO,
} from '@kineticflux/shared-dto/health/webhookDeliverability.dto';
export { WebhookDeliveryResultENUM } from '@kineticflux/shared-dto/enums/index';
