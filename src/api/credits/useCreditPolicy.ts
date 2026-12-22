import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type { CreditPolicyDTO, UpdateCreditPolicyDTO } from '@kineticflux/shared-dto/token-svc/creditPolicy.dto';

/**
 * token-svc also says when the terms start to hold, while a switch of the
 * billing period waits; null or absent: they hold now. Not in shared-dto's
 * `CreditPolicyDTO` yet.
 */
export type CreditPolicy = CreditPolicyDTO & { termsEffectiveAt?: string | null };

/**
 * An org's effective credit policy (Flux D Task 9's svc proxy over
 * token-svc's `CreditPolicyService`). GET always resolves — token-svc
 * returns the built-in default shape when no `org_credit_policy` row exists
 * yet.
 *
 * PATCH is a partial merge. The svc proxy enforces the RBAC split described
 * on `UpdateCreditPolicyDTO`: an org-scoped caller (`ORG_BUDGET_MANAGE`) may
 * send `thresholdPercents` only — the billing-terms fields (`billingMode`,
 * `billingPeriod`, `allotmentCredits`, `overageCapCredits`,
 * `rolloverPercent`, `negotiatedOverageRateMicroCents`) are rejected 403
 * unless the caller also holds `PLATFORM_ADMIN`. `CreditPolicyForm` mirrors
 * that split client-side so a non-platform-admin never even attempts to send
 * those fields.
 */
export function creditPolicyQueryKey(orgId: string) {
  return ['org', orgId, 'credit-policy'] as const;
}

export function useCreditPolicy(orgId: string | undefined) {
  return useQuery<CreditPolicy>({
    queryKey: creditPolicyQueryKey(orgId ?? ''),
    enabled: Boolean(orgId),
    refetchOnWindowFocus: true,
    queryFn: async () =>
      (await client.get<CreditPolicy>(`/organizations/${orgId}/token-svc/credit/policy`)).data,
  });
}

export function useUpdateCreditPolicy(orgId: string) {
  const qc = useQueryClient();
  return useMutation<CreditPolicyDTO, unknown, UpdateCreditPolicyDTO>({
    onError: shownByCaller,
    mutationFn: async (body) =>
      (await client.patch<CreditPolicyDTO>(`/organizations/${orgId}/token-svc/credit/policy`, body)).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: creditPolicyQueryKey(orgId) });
    },
  });
}
