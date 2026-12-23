import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Trigger } from '@kineticflux/shared-dto/triggers/trigger.entity';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { flowTriggersQueryKey } from './useFlowTriggers';
import { handshakesQueryKey } from './useWebhookHandshakes';

/**
 * Whether the vendor makes the signing secret of a trigger, so that a person has to enter it,
 * and whether somebody has. svc keeps both in the trigger's config and answers no secret ever.
 */
export function vendorSecretOf(trigger: Pick<Trigger, 'config'>): { isStored: boolean } | null {
  const { secretProvenance, signingSecretSupplied } = trigger.config ?? {};
  return secretProvenance === 'VENDOR_MINTED' ? { isStored: signingSecretSupplied === true } : null;
}

/** What svc takes: 16 to 512 characters of printable ASCII, without a space. */
export const isSigningSecret = (text: string): boolean => /^[\x21-\x7e]{16,512}$/.test(text);

/**
 * PUT …/triggers/:triggerId/signing-secret. react-query keeps the variables of a mutation, so
 * call `reset()` when it has settled: the secret goes with it (`gcTime`).
 */
export function useSetTriggerSigningSecret(orgId: string, flowId: string) {
  const qc = useQueryClient();
  return useMutation<void, unknown, { triggerId: string; signingSecret: string }>({
    gcTime: 0,
    onError: shownByCaller,
    mutationFn: async ({ triggerId, signingSecret }) => {
      await client.put(
        `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/triggers/${encodeURIComponent(triggerId)}/signing-secret`,
        { signingSecret },
      );
    },
    onSuccess: async (_, { triggerId }) => {
      // The tokens go at once. What shows them asks again: it may still take one (svc-1006-04).
      void qc.resetQueries({ queryKey: handshakesQueryKey(orgId, flowId, triggerId) });
      // Written here, not asked for: svc reads the list from a replica, which may not have it yet.
      const queryKey = flowTriggersQueryKey(orgId, flowId);
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<Trigger[]>(queryKey, (rows) =>
        rows?.map((row) => (row.triggerId === triggerId ? { ...row, config: { ...row.config, signingSecretSupplied: true } } : row)),
      );
    },
  });
}
