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
  markAcknowledged: (notice: PendingConsentNoticeDTO) => void;
}

const ackKey = (n: PendingConsentNoticeDTO) => `${n.noticeId}:${n.version}`;

/**
 * Feature-scoped consent gate: blocks a single surface (e.g. Community
 * Templates) until its notice is acknowledged. ONCE notices only appear in
 * the pending list while unsatisfied, so any match blocks until acked. Server
 * always returns EVERY_TIME notices even when `satisfied: true`, so those
 * would re-block forever without the local sentinel below — `ackedThisEntry`
 * starts empty on every mount (do not adjust during render) so an EVERY_TIME
 * gate re-prompts on each fresh entry into the surface. A feature can have
 * several notices: they are offered one by one, the missing ones first.
 */
export function useConsentGate(featureKey: ConsentFeatureKeyENUM): ConsentGateState {
  const orgId = useActiveOrgId();
  const { data: pending, isLoading, isError } = usePendingConsents(orgId);
  const [ackedThisEntry, setAckedThisEntry] = useState<readonly string[]>([]);
  const markAcknowledged = (notice: PendingConsentNoticeDTO) => setAckedThisEntry((acked) => [...acked, ackKey(notice)]);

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

  const open = (pending ?? []).filter((n) => n.featureKey === featureKey && !ackedThisEntry.includes(ackKey(n)));
  const notice = open.find((n) => !n.satisfied) ?? open[0] ?? null;

  return { loading: false, blocked: notice !== null, notice, orgId, markAcknowledged };
}
