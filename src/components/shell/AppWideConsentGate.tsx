import { ConsentGateTypeENUM } from '@kineticflux/shared-dto/enums/consent.enum';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { usePendingConsents } from '@/api/consent/usePendingConsents';
import { ConsentModal } from '@/modals/ConsentModal/ConsentModal';

/**
 * Shell-mounted, always-on gate for APP_WIDE consent notices (e.g. a ToS
 * update). Unlike useConsentGate (feature-scoped, opt-in per surface), this
 * has no local ack sentinel — it just reflects server state, so the modal
 * stays up until the acknowledge mutation succeeds and the pending-query
 * invalidation drops the notice from the list.
 */
export function AppWideConsentGate() {
  const orgId = useActiveOrgId();
  const { data: pending } = usePendingConsents(orgId);
  const notice = pending?.find((n) => n.gateType === ConsentGateTypeENUM.APP_WIDE && !n.satisfied) ?? null;

  if (!notice || !orgId) return null;

  // No onCancel — this variant is blocking; the modal disallows ESC/backdrop
  // dismissal and the pending refetch after ack is what removes it.
  return <ConsentModal notice={notice} orgId={orgId} open onAcknowledged={() => {}} />;
}
