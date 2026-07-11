import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { TierPublicListDTO } from '@kineticflux/shared-dto/tiers/tierPublicView.dto';

/**
 * react-query hooks for the svc tier-registry proxy routes consumed by the
 * canvas' llm-node Model-source config (§12 of
 * `docs/superpowers/specs/2026-07-05-capability-tiers-and-routing-design.md`).
 *
 * `useCreditRateCard` is re-exported (not duplicated) from
 * `api/flux/useFluxPricing.ts`, which already owns the Flux Credit rate-card
 * query — this file is the single `tiers`-scoped import surface for both the
 * tier registry and the rate card, without a second copy of the query logic.
 */
export { useCreditRateCard } from '@/api/flux/useFluxPricing';
export type {
  CreditRateCardDTO,
  CreditRateCardItemDTO,
} from '@kineticflux/shared-dto/credit/creditRateCard.dto';
export type { TierPublicViewDTO, TierPublicListDTO } from '@kineticflux/shared-dto/tiers/tierPublicView.dto';

const TIERS_PUBLISHED_KEY_PREFIX = ['tiers', 'published'] as const;

export function tiersPublishedQueryKey(orgId: string) {
  return [...TIERS_PUBLISHED_KEY_PREFIX, orgId] as const;
}

/**
 * Published tier-versions visible to org members (FLOW_READ) — powers the
 * canvas' KF-tier version picker and the build-time capability check.
 * `servableCapabilities` is a server-computed EXISTENTIAL aggregate across
 * the tier-version's published candidates (true iff at least one candidate
 * supports it) — see `TierPublicViewDTO`'s own doc comment. Do not treat it
 * as a "floor"/"requires" gate.
 */
export function usePublishedTiers(orgId: string | undefined) {
  return useQuery<TierPublicListDTO>({
    queryKey: tiersPublishedQueryKey(orgId ?? ''),
    enabled: Boolean(orgId),
    queryFn: async () =>
      (await client.get<TierPublicListDTO>(`/organizations/${orgId}/tiers/published`)).data,
  });
}
