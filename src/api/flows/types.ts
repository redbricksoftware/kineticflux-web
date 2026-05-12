import type { Flow } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import type { BulkSetEntry } from '@/pages/FlowsCanvasPage/WebhookSecretCacheContext';

/**
 * Web-local widening of the Flow response shape for PATCH /flows/:id.
 * svc adds `triggerSecrets` as a one-time envelope when a save introduces
 * new webhook trigger vertices. Kept out of shared-dto because no other
 * consumer needs it.
 *
 * Shape change (2026-05-12): `triggerSecrets` is now an array of BulkSetEntry
 * objects (`{ vertexId, signingSecret?, pollingSecret? }`) rather than a
 * `Record<string, string>`. Both signing and polling plaintexts travel in
 * the same envelope item so a single bulkSet call seeds both reveal blocks.
 */
export type FlowWithTriggerSecrets = Flow & {
  triggerSecrets?: BulkSetEntry[];
};
