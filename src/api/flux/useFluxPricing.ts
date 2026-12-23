import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type { CreditRateCardDTO } from '@kineticflux/shared-dto/credit/creditRateCard.dto';
import type {
  TierCreditRateDTO,
  PublishTierRateResponseDTO,
} from '@kineticflux/shared-dto/credit/tierCreditRate.dto';
import type { MarginReadoutDTO } from '@kineticflux/shared-dto/credit/marginReadout.dto';
import type { CreditReconciliationRowDTO as ReconciliationRow } from '@kineticflux/shared-dto/credit/creditReconciliation.dto';
import type { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';

/**
 * react-query hooks for svc's Flux Credit proxy routes
 * (`/admin/token-svc/credit/*`, `/organizations/:orgId/token-svc/credit/*`),
 * mirroring the `client` + query-key + invalidation conventions established
 * in `src/api/cost/useUsageBreakdown.ts` and `src/api/organizations/useUpdateOrg.ts`.
 *
 * The peg-authoring and tier-rate-authoring request bodies
 * (`SetPegDTO` / `CreateTierRateDTO` / `PublishTierRateDTO`) are token-svc-LOCAL
 * write DTOs, not shared-dto types — web cannot import from `token-svc/`, so
 * their shapes are duplicated here as local interfaces. Response shapes that
 * DO have a shared-dto contract (`CreditRateCardDTO`, `TierCreditRateDTO`,
 * `PublishTierRateResponseDTO`, `MarginReadoutDTO`, `CreditReconciliationRowDTO`)
 * are imported type-only from their feature subpaths per the web shared-dto
 * import discipline.
 *
 * The org credit-balance hook lives separately at
 * `src/api/credits/useCreditBalance.ts` (Flux D Task 24) — it targets the
 * period-scoped `CreditVerdictDTO` shape from Task 9's proxy, not the earlier
 * `CreditBalanceDTO` this file used to expose.
 */

// ---------------------------------------------------------------------------
// Local request/response shapes with no shared-dto contract (admin-only,
// token-svc-internal write DTOs — see token-svc/src/credit/dto/*.ts).
// ---------------------------------------------------------------------------

/** GET /admin/token-svc/credit/peg response — the currently-effective peg. */
export interface CurrentCreditPegDTO {
  creditValueMicroCents: string;
}

/** POST /admin/token-svc/credit/peg response — the freshly-appended peg row. */
export interface CreditPegDTO {
  id: string;
  creditValueMicroCents: string;
  effectiveFrom: string;
  createdBy: string | null;
  createdAt: string;
}

/** POST /admin/token-svc/credit/peg request body — mirrors token-svc's `SetPegDTO`. */
export interface SetPegBody {
  /** Non-negative integer string, e.g. '990000' = $0.0099. */
  creditValueMicroCents: string;
  /** ISO-8601 timestamp this peg becomes effective. */
  effectiveFrom: string;
  createdBy?: string;
}

/** POST /admin/token-svc/credit/tier-rates request body — mirrors token-svc's `CreateTierRateDTO`. */
export interface CreateTierRateBody {
  tierKey: TierKeyENUM;
  version: string;
  provider: string;
  modelSlug: string;
  inPerCredit: number;
  outPerCredit: number;
  cacheReadPerCredit: number;
  cacheWritePerCredit: number;
  marginTargetBps?: number;
  marginFloorBps?: number;
  rateChangeNote?: string;
  notifyTenants?: boolean;
}

/** PATCH /admin/token-svc/credit/tier-rates/:id request body; null takes the note away. */
export type UpdateTierRateBody = Omit<CreateTierRateBody, 'tierKey' | 'version' | 'rateChangeNote'> & {
  rateChangeNote: string | null;
  /** As in `PublishTierRateArgs`: nothing is saved over a draft that somebody else has changed. */
  expectedRevision?: number;
};

/** A tier rate card that is not published. An older token-svc does not count its changes. */
export type TierRateDraft = TierCreditRateDTO & { revision?: number };

/** POST /admin/token-svc/credit/tier-rates/:id/publish args — mirrors token-svc's `PublishTierRateDTO` + the path param. */
export interface PublishTierRateArgs {
  id: string;
  publishedBy: string;
  /** That of the draft on the screen: 409 TIER_DRAFT_CHANGED, with the draft as it is now, when it has another one. */
  expectedRevision?: number;
}

/** `unknownCostEventCount`: events that the cost leaves out. An older token-svc does not send it. */
export type CreditReconciliationRowDTO = ReconciliationRow & { unknownCostEventCount?: number };

/** GET /admin/token-svc/credit/reconciliation query params. */
export interface ReconciliationParams {
  orgId?: string;
  from?: string;
  to?: string;
  groupBy?: 'tier' | 'org' | 'period';
}

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

const FLUX_PEG_QUERY_KEY = ['flux', 'peg'] as const;
const FLUX_RATE_CARD_KEY_PREFIX = ['flux', 'rate-card'] as const;
const FLUX_TIER_RATE_KEY_PREFIX = ['flux', 'tier-rate'] as const;
const FLUX_TIER_RATE_DRAFTS_KEY = [...FLUX_TIER_RATE_KEY_PREFIX, 'drafts'] as const;
const FLUX_RECONCILIATION_KEY_PREFIX = ['flux', 'reconciliation'] as const;

function fluxRateCardQueryKey(orgId: string) {
  return [...FLUX_RATE_CARD_KEY_PREFIX, orgId] as const;
}

function fluxMarginReadoutQueryKey(id: string) {
  return [...FLUX_TIER_RATE_KEY_PREFIX, id, 'margin-readout'] as const;
}

function fluxReconciliationQueryKey(params: ReconciliationParams) {
  return [...FLUX_RECONCILIATION_KEY_PREFIX, params.orgId ?? null, params.from ?? null, params.to ?? null, params.groupBy ?? null] as const;
}

// ---------------------------------------------------------------------------
// ADMIN (platform) hooks
// ---------------------------------------------------------------------------

/** Currently-effective credit peg. */
export function usePeg() {
  return useQuery<CurrentCreditPegDTO>({
    queryKey: FLUX_PEG_QUERY_KEY,
    queryFn: async () => (await client.get<CurrentCreditPegDTO>('/admin/token-svc/credit/peg')).data,
  });
}

/** Set a new effective-dated credit peg (append-only — never updates an existing row). */
export function useSetPeg() {
  const qc = useQueryClient();
  return useMutation<CreditPegDTO, unknown, SetPegBody>({
    onError: shownByCaller,
    mutationFn: async (body) => (await client.post<CreditPegDTO>('/admin/token-svc/credit/peg', body)).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: FLUX_PEG_QUERY_KEY });
      // token-svc's /margin-readout and /reconciliation are LIVE-computed
      // against the CURRENT peg (marginReadout via pricing.current(); recon via
      // resolveAt(to ?? now)), NOT snapshotted — so a peg change silently
      // staleness every cached margin-readout and any open-ended recon query.
      // Invalidate both prefixes. (The rate-card shows tokens-per-credit, which
      // the peg doesn't change, so it is deliberately NOT invalidated here.)
      void qc.invalidateQueries({ queryKey: FLUX_TIER_RATE_KEY_PREFIX });
      void qc.invalidateQueries({ queryKey: FLUX_RECONCILIATION_KEY_PREFIX });
    },
  });
}

/** The tier rate cards that are not published yet, newest first. */
export function useTierRateDrafts() {
  return useQuery<TierRateDraft[]>({
    queryKey: FLUX_TIER_RATE_DRAFTS_KEY,
    queryFn: async () =>
      (await client.get<{ items: TierRateDraft[] }>('/admin/token-svc/credit/tier-rates/drafts')).data.items,
  });
}

/** Whatever became of a request about a draft, the list may be another one now. */
function useReloadDrafts() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: FLUX_TIER_RATE_DRAFTS_KEY });
}

/** Create a DRAFT tier rate card. */
export function useCreateTierRate() {
  return useMutation<TierRateDraft, unknown, CreateTierRateBody>({
    onError: shownByCaller,
    onSettled: useReloadDrafts(),
    mutationFn: async (body) =>
      (await client.post<TierRateDraft>('/admin/token-svc/credit/tier-rates', body)).data,
  });
}

/** Change a DRAFT. Its tier and version stay: for others, delete it and make a new one. */
export function useUpdateTierRateDraft() {
  return useMutation<TierRateDraft, unknown, { id: string; body: UpdateTierRateBody }>({
    onError: shownByCaller,
    onSettled: useReloadDrafts(),
    mutationFn: async ({ id, body }) =>
      (await client.patch<TierRateDraft>(`/admin/token-svc/credit/tier-rates/${encodeURIComponent(id)}`, body)).data,
  });
}

/** Delete a DRAFT; its version is free again then. */
export function useDeleteTierRateDraft() {
  return useMutation<void, unknown, string>({
    onError: shownByCaller,
    onSettled: useReloadDrafts(),
    mutationFn: async (id) => {
      await client.delete(`/admin/token-svc/credit/tier-rates/${encodeURIComponent(id)}`);
    },
  });
}

/**
 * Publish a DRAFT tier rate card — snapshots the blended margin + model price
 * id (immutable thereafter). Invalidates the client-visible rate card (a newly
 * PUBLISHED tier becomes visible there) and this rate's margin readout (the
 * publish snapshots it).
 */
export function usePublishTierRate() {
  const qc = useQueryClient();
  return useMutation<PublishTierRateResponseDTO, unknown, PublishTierRateArgs>({
    onError: shownByCaller,
    onSettled: useReloadDrafts(),
    mutationFn: async ({ id, publishedBy, expectedRevision }) =>
      (
        await client.post<PublishTierRateResponseDTO>(`/admin/token-svc/credit/tier-rates/${id}/publish`, {
          publishedBy,
          expectedRevision,
        })
      ).data,
    onSuccess: (_data, { id }) => {
      void qc.invalidateQueries({ queryKey: FLUX_RATE_CARD_KEY_PREFIX });
      void qc.invalidateQueries({ queryKey: fluxMarginReadoutQueryKey(id) });
    },
  });
}

/** Margin readout for a tier rate card (works both pre- and post-publish). */
export function useMarginReadout(id: string | undefined) {
  return useQuery<MarginReadoutDTO>({
    queryKey: fluxMarginReadoutQueryKey(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () =>
      (await client.get<MarginReadoutDTO>(`/admin/token-svc/credit/tier-rates/${id}/margin-readout`)).data,
  });
}

/** Realized-margin reconciliation: revenue (credits at peg) vs. actual provider cost, optionally grouped. */
export function useReconciliation(params: ReconciliationParams = {}) {
  return useQuery<CreditReconciliationRowDTO[]>({
    queryKey: fluxReconciliationQueryKey(params),
    queryFn: async () =>
      (
        await client.get<CreditReconciliationRowDTO[]>('/admin/token-svc/credit/reconciliation', {
          params,
        })
      ).data,
  });
}

// ---------------------------------------------------------------------------
// ORG hooks
// ---------------------------------------------------------------------------

/** Published credit rate card — tokens per credit for every PUBLISHED tier/version. */
export function useCreditRateCard(orgId: string | undefined) {
  return useQuery<CreditRateCardDTO>({
    queryKey: fluxRateCardQueryKey(orgId ?? ''),
    enabled: Boolean(orgId),
    queryFn: async () =>
      (await client.get<CreditRateCardDTO>(`/organizations/${orgId}/token-svc/credit/rate-card`)).data,
  });
}
