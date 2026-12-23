import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type { CreditPolicyDTO, UpdateCreditPolicyDTO } from '@kineticflux/shared-dto/token-svc/creditPolicy.dto';
import { creditPolicyQueryKey } from './useCreditPolicy';
import { creditBalanceQueryKey } from './useCreditBalance';
import { billingSubscriptionQueryKey } from '@/api/billing/useBilling';

/**
 * FLUX-UX-3 C3 (T6) — PLATFORM_ADMIN-only mutations backing the /admin
 * org-detail Credits & Billing card. Unlike `useCreditPolicy`'s org-scoped
 * PATCH (which RBAC-splits the body so a non-platform-admin caller never
 * even attempts the billing-terms fields — see that file), the admin route
 * (`AdminTokenSvcController`, svc `b5ab87a0`) requires no split: a
 * PLATFORM_ADMIN caller may set every `UpdateCreditPolicyDTO` field in one
 * write, including the FLUX-UX-1 C1 velocity caps.
 *
 * `CreateCreditGrantBody` / `CreditGrantRowDTO` mirror svc's own proxy DTOs
 * (`svc/src/token-svc/dto/credit.dto.ts` `CreateCreditGrantDTO` /
 * `CreditGrantRowDTO`) — these are svc-local proxy shapes, not shared-dto
 * types (same rationale as the peg/tier-rate write bodies in
 * `src/api/flux/useFluxPricing.ts`: web cannot import from `token-svc/` or
 * svc's own `src/`, so the shape is duplicated here). `actorUserId` is
 * deliberately absent from the request body — svc derives it server-side
 * from the verified JWT and threads it into the forwarded call, so a caller
 * can never spoof the audit trail.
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
  const qc = useQueryClient();
  return useMutation<CreditPolicyDTO, unknown, UpdateCreditPolicyDTO>({
    onError: shownByCaller,
    mutationFn: async (body) =>
      (await client.patch<CreditPolicyDTO>(`/admin/token-svc/orgs/${orgId}/credit/policy`, body)).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: creditPolicyQueryKey(orgId) });
      // The billing terms also drive the BALANCE verdict — `configured`,
      // `effectiveLimitCredits` and `canProceed` are all derived from them —
      // so a terms save that refreshed only the policy row left a
      // just-bootstrapped org still showing "not on a credit plan" until the
      // admin hit retry. Symmetric with the grant path below.
      void qc.invalidateQueries({ queryKey: creditBalanceQueryKey(orgId) });
    },
  });
}

export function useIssueCreditGrant(orgId: string) {
  const qc = useQueryClient();
  return useMutation<CreditGrantRowDTO, unknown, CreateCreditGrantBody>({
    onError: shownByCaller,
    mutationFn: async (body) =>
      (await client.post<CreditGrantRowDTO>(`/admin/token-svc/orgs/${orgId}/credit/grants`, body)).data,
    onSuccess: () => {
      // A grant changes grantedCredits/remainingCredits/canProceed, not the
      // policy's billing-terms shape, so only the balance verdict needs
      // invalidating.
      void qc.invalidateQueries({ queryKey: creditBalanceQueryKey(orgId) });
    },
  });
}

/** The organization gets the terms of the Team plan, and is cancelled until it subscribes. No change for one on Team. */
export function useEndEnterprisePlan(orgId: string) {
  const qc = useQueryClient();
  return useMutation<void, unknown, void>({
    onError: shownByCaller,
    mutationFn: async () => {
      await client.delete(`/admin/token-svc/billing/organizations/${encodeURIComponent(orgId)}/enterprise-terms`);
    },
    onSuccess: () => {
      for (const queryKey of [billingSubscriptionQueryKey(orgId), creditPolicyQueryKey(orgId), creditBalanceQueryKey(orgId)]) void qc.invalidateQueries({ queryKey });
    },
  });
}
