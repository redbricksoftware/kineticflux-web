import type { Flow } from '@kineticflux/shared-dto/dist/runs/flow.entity';

/**
 * Web-local widening of the Flow response shape for PATCH /flows/:id.
 * svc adds `triggerSecrets` as a one-time envelope when a save introduces
 * new webhook trigger vertices. Kept out of shared-dto because no other
 * consumer needs it.
 */
export type FlowWithTriggerSecrets = Flow & {
  triggerSecrets?: Record<string, string>;
};
