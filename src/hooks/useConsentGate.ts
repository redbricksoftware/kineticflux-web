import { useState } from 'react';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';
import type { ConsentFeatureKeyENUM } from '@kineticflux/shared-dto/enums/consent.enum';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { usePendingConsents } from '@/api/consent/usePendingConsents';

export interface ConsentGateState {
  loading: boolean;
  blocked: boolean;
  notice: PendingConsentNoticeDTO | null;
  orgId: string | null;
  markAcknowledged: () => void;
}

/**
 * Feature-scoped consent gate: blocks a single surface (e.g. Community
 * Templates) until its notice is acknowledged. ONCE notices only appear in
 * the pending list while unsatisfied, so any match blocks until acked. Server
 * always returns EVERY_TIME notices even when `satisfied: true`, so those
 * would re-block forever without the local sentinel below — `ackedThisEntry`
 * starts false on every mount (do not adjust during render) so an EVERY_TIME
 * gate re-prompts on each fresh entry into the surface.
 */
export function useConsentGate(featureKey: ConsentFeatureKeyENUM): ConsentGateState {
  const orgId = useActiveOrgId();
  const { data: pending, isLoading, isError } = usePendingConsents(orgId);
  const [ackedThisEntry, setAckedThisEntry] = useState(false);
  const markAcknowledged = () => setAckedThisEntry(true);

  if (isLoading) {
    // Fail-closed: we don't yet know whether a gate applies.
    return { loading: true, blocked: true, notice: null, orgId, markAcknowledged };
  }

  if (isError) {
    // WEB-BUG-022: fail-closed on a fetch error too — an unknown state must
    // never be treated as "no gate applies". This only affects whether the UI
    // proactively shows/blocks the surface; the gated mutation itself is
    // still server-enforced via @RequiresConsent regardless of this branch.
    return { loading: false, blocked: true, notice: null, orgId, markAcknowledged };
  }

  const matched = pending?.find((n) => n.featureKey === featureKey) ?? null;
  const blocked = matched != null && !ackedThisEntry;

  return { loading: false, blocked, notice: blocked ? matched : null, orgId, markAcknowledged };
}
