import { client } from '@/api/client';
import { useInvalidatingMutation } from '@/api/lib/queryFactories';
import type { CreditPolicyDTO, UpdateCreditPolicyDTO } from '@redbricksoftware/token-svc-sdk/types';
import { creditPolicyQueryKey } from './useCreditPolicy';
import { creditBalanceQueryKey } from './useCreditBalance';
import { billingSubscriptionQueryKey } from '@/api/billing/useBilling';

/**
 * FLUX-UX-3 C3 (T6) — PLATFORM_ADMIN-only mutations backing the /admin
 * org-detail Credits & Billing card.
 */

/** POST /admin/token-svc/orgs/:id/credit/grants request body. */
export interface CreateCreditGrantBody {
  /** Whole credits, optionally prefixed with '-' for a clawback. */
  amountCredits: string;
  reason: string;
  /** Caller-generated dedup key — a retried/double-fired submit replays the same grant. */
  idempotencyKey: string;
}

/** POST /admin/token-svc/orgs/:id/credit/grants response — token-svc's created (or idempotently-replayed) grant row. */
export interface CreditGrantRowDTO {
  id: string;
  orgId: string;
  source: string;
  amountCredits: string;
  grantedAt: string;
  expiresAt: string | null;
  periodKey: string | null;
  metadata: Record<string, unknown>;
  idempotencyKey: string | null;
  createdAt: string;
}

export function useAdminUpdateCreditPolicy(orgId: string) {
  return useInvalidatingMutation<CreditPolicyDTO, unknown, UpdateCreditPolicyDTO>(
    async (body) => (await client.patch<CreditPolicyDTO>(`/admin/token-svc/orgs/${orgId}/credit/policy`, body)).data,
    { invalidateKeys: [creditPolicyQueryKey(orgId), creditBalanceQueryKey(orgId)] },
  );
}

export function useIssueCreditGrant(orgId: string) {
  return useInvalidatingMutation<CreditGrantRowDTO, unknown, CreateCreditGrantBody>(
    async (body) => (await client.post<CreditGrantRowDTO>(`/admin/token-svc/orgs/${orgId}/credit/grants`, body)).data,
    { invalidateKeys: [creditBalanceQueryKey(orgId)] },
  );
}

/** The organization gets the terms of the Team plan, and is cancelled until it subscribes. No change for one on Team. */
export function useEndEnterprisePlan(orgId: string) {
  return useInvalidatingMutation<void, unknown, void>(
    async () => {
      await client.delete(`/admin/token-svc/billing/organizations/${encodeURIComponent(orgId)}/enterprise-terms`);
    },
    {
      invalidateKeys: [
        billingSubscriptionQueryKey(orgId),
        creditPolicyQueryKey(orgId),
        creditBalanceQueryKey(orgId),
      ],
    },
  );
}
