import { useState, useCallback } from 'react';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type { SubscriptionDTO } from '@kineticflux/shared-dto/billing/subscription.dto';
import type { InvoiceListDTO } from '@kineticflux/shared-dto/billing/invoiceSummary.dto';
import type { CheckoutSessionDTO } from '@kineticflux/shared-dto/billing/checkoutSession.dto';
import type { PortalSessionDTO } from '@kineticflux/shared-dto/billing/portalSession.dto';

/**
 * Flux Credit Core Workstream C, Task 16 — hooks over svc's org-scoped
 * billing proxy (Task 7: `/organizations/:orgId/token-svc/billing/*`).
 */

export function billingSubscriptionQueryKey(orgId: string) {
  return ['org', orgId, 'billing', 'subscription'] as const;
}

export function useBillingSubscription(orgId: string | undefined) {
  return useQuery<SubscriptionDTO>({
    queryKey: billingSubscriptionQueryKey(orgId ?? ''),
    enabled: Boolean(orgId),
    refetchOnWindowFocus: true,
    queryFn: async () =>
      (await client.get<SubscriptionDTO>(`/organizations/${orgId}/token-svc/billing/subscription`)).data,
  });
}

export function billingInvoicesQueryKey(orgId: string) {
  return ['org', orgId, 'billing', 'invoices'] as const;
}

/**
 * Cursor-paginated invoice history — same `{items, nextCursor}` +
 * `useInfiniteQuery` shape as `useNotifications`'s list query.
 */
export function useBillingInvoices(orgId: string | undefined) {
  return useInfiniteQuery({
    queryKey: billingInvoicesQueryKey(orgId ?? ''),
    enabled: Boolean(orgId),
    refetchOnWindowFocus: true,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const res = await client.get<InvoiceListDTO>(`/organizations/${orgId}/token-svc/billing/invoices`, {
        params: { cursor: pageParam ?? undefined },
      });
      return res.data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/**
 * A UUID stable across retries of the SAME purchase intent, regenerated once
 * the intent succeeds — so a double-click or a retried request mints exactly
 * one Stripe Checkout Session (svc's `assertIdempotencyKey` forwards this
 * verbatim as the `Idempotency-Key` header to token-svc). Not exported: it is
 * an implementation detail of the checkout-minting mutations below, not
 * something callers should have to manage themselves.
 */
function useIdempotencyKey(): { key: string; regenerate: () => void } {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const regenerate = useCallback(() => setKey(crypto.randomUUID()), []);
  return { key, regenerate };
}

export interface CheckoutSessionRequest {
  successUrl: string;
  cancelUrl: string;
}

/** Mint a Stripe top-up Checkout redirect URL. Caller navigates via `window.location.assign(data.url)`. */
export function useTopUpSession(orgId: string) {
  const idempotency = useIdempotencyKey();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (body: CheckoutSessionRequest) =>
      (
        await client.post<CheckoutSessionDTO>(
          `/organizations/${orgId}/token-svc/billing/top-up-session`,
          body,
          { headers: { 'Idempotency-Key': idempotency.key } },
        )
      ).data,
    onSuccess: () => idempotency.regenerate(),
  });
}

export interface PortalSessionRequest {
  returnUrl: string;
}

/** Mint a Stripe Customer Portal session. Caller navigates via `window.location.assign(data.url)`. */
export function useManageBillingPortal(orgId: string) {
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (body: PortalSessionRequest) =>
      (await client.post<PortalSessionDTO>(`/organizations/${orgId}/token-svc/billing/portal-session`, body)).data,
  });
}
