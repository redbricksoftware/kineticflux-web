import type { Flow } from '@kineticflux/shared-dto/dist/runs/flow.entity';

export interface TriggerSecretReveal {
  signingSecret?: string;
  pollingSecret?: string;
}

/**
 * Web-local widening of the Flow response shape for PATCH /flows/:id.
 * svc adds `triggerSecrets` as a one-time envelope when a save introduces
 * new webhook trigger vertices. Kept out of shared-dto because no other
 * consumer needs it.
 *
 * Wire shape matches svc's FlowWithTriggerSecretsDTO: a vertexId-keyed map.
 * The canvas cache wants an array, so useUpdateFlow flattens the entries
 * before calling bulkSet.
 */
export type FlowWithTriggerSecrets = Flow & {
  triggerSecrets?: Record<string, TriggerSecretReveal>;
};
