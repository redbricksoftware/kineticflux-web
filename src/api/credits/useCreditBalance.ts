import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CreditVerdictDTO } from '@kineticflux/shared-dto/token-svc/creditCheck.dto';

/**
 * Period-scoped credit verdict for an org (Flux D Task 9's svc proxy over
 * token-svc's `CreditGateService.creditVerdict`). Supersedes the stale
 * `useOrgCreditBalance` in `src/api/flux/useFluxPricing.ts` (removed —
 * it typed the response as the pre-Task-9 `CreditBalanceDTO`, which no
 * longer matches the wire shape and had zero call sites).
 */
export function creditBalanceQueryKey(orgId: string) {
  return ['org', orgId, 'credit-balance'] as const;
}

export function useCreditBalance(orgId: string | undefined) {
  return useQuery<CreditVerdictDTO>({
    queryKey: creditBalanceQueryKey(orgId ?? ''),
    enabled: Boolean(orgId),
    refetchOnWindowFocus: true,
    queryFn: async () =>
      (await client.get<CreditVerdictDTO>(`/organizations/${orgId}/token-svc/credit/balance`)).data,
  });
}
