import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { showSaved } from '@/api/showSaved';
import type { TierPublicListDTO } from '@kineticflux/shared-dto/tiers/tierPublicView.dto';
import type {
  TierOrgConfigViewDTO,
  UpdateTierOrgConfigDTO,
} from '@kineticflux/shared-dto/tiers/tierOrgConfig.entity';
import type { ServedModelDTO } from '@kineticflux/shared-dto/tiers/servedModel.dto';

/**
 * react-query hooks for the svc tier-registry proxy routes consumed by the
 * canvas' llm-node Model-source config (§12 of
 * `docs/superpowers/specs/2026-07-05-capability-tiers-and-routing-design.md`)
 * and the org-level enterprise allowlist/disclosure surface (§7/§11 of the
 * same spec).
 *
 * `useCreditRateCard` is re-exported (not duplicated) from
 * `api/flux/useFluxPricing.ts`, which already owns the Flux Credit rate-card
 * query — this file is the single `tiers`-scoped import surface for the tier
 * registry, the rate card, the org tier-policy config, and the served-model
 * disclosure reveal, without a second copy of the query logic.
 */
export { useCreditRateCard } from '@/api/flux/useFluxPricing';
export type {
  CreditRateCardDTO,
  CreditRateCardItemDTO,
} from '@kineticflux/shared-dto/credit/creditRateCard.dto';
export type { TierPublicViewDTO, TierPublicListDTO } from '@kineticflux/shared-dto/tiers/tierPublicView.dto';
export type { TierOrgConfigViewDTO, UpdateTierOrgConfigDTO } from '@kineticflux/shared-dto/tiers/tierOrgConfig.entity';
export type { ServedModelDTO } from '@kineticflux/shared-dto/tiers/servedModel.dto';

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

const TIER_ORG_CONFIG_KEY_PREFIX = ['tiers', 'org-config'] as const;

export function tierOrgConfigQueryKey(orgId: string) {
  return [...TIER_ORG_CONFIG_KEY_PREFIX, orgId] as const;
}

/**
 * The org's tier-routing policy — provider allowlist + model-disclosure flag
 * (Task 19's enterprise settings surface). Permission `PROVIDER_ALLOWLIST_MANAGE`.
 */
export function useTierOrgConfig(orgId: string | undefined) {
  return useQuery<TierOrgConfigViewDTO>({
    queryKey: tierOrgConfigQueryKey(orgId ?? ''),
    enabled: Boolean(orgId),
    queryFn: async () =>
      (await client.get<TierOrgConfigViewDTO>(`/organizations/${orgId}/tier-policy`)).data,
  });
}

export function useUpdateTierOrgConfig(orgId: string) {
  const qc = useQueryClient();
  return useMutation<TierOrgConfigViewDTO, unknown, UpdateTierOrgConfigDTO>({
    onError: shownByCaller,
    mutationFn: async (body) =>
      (await client.patch<TierOrgConfigViewDTO>(`/organizations/${orgId}/tier-policy`, body)).data,
    onSuccess: (_saved, sent) => {
      showSaved<TierOrgConfigViewDTO>(qc, tierOrgConfigQueryKey(orgId), sent);
      void qc.invalidateQueries({ queryKey: tierOrgConfigQueryKey(orgId) });
    },
  });
}

const SERVED_MODELS_KEY_PREFIX = ['tiers', 'served-models'] as const;

export function servedModelsQueryKey(orgId: string, flowRunId: string) {
  return [...SERVED_MODELS_KEY_PREFIX, orgId, flowRunId] as const;
}

/**
 * Per-vertex served-model disclosure reveal for a flow run (Task 20's svc
 * route, built in parallel with this hook — see `ServedModelDTO`'s doc
 * comment). The endpoint itself only ever returns real data when the org's
 * modelDisclosure setting is on AND the caller holds TIER_MODEL_DISCLOSE;
 * callers must still pass `enabled: false` when either condition is false so
 * this never fires against a route the caller isn't positioned to see
 * meaningful data from.
 */
export function useServedModels(
  orgId: string,
  flowRunId: string,
  options?: { enabled?: boolean },
) {
  return useQuery<ServedModelDTO[]>({
    queryKey: servedModelsQueryKey(orgId, flowRunId),
    enabled: Boolean(orgId && flowRunId) && (options?.enabled ?? true),
    queryFn: async () =>
      (await client.get<ServedModelDTO[]>(`/organizations/${orgId}/runs/${flowRunId}/served-models`)).data,
  });
}
