import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ConsentGateTypeENUM } from '@kineticflux/shared-dto/enums/consent.enum';
import { Dialog, DialogTitle, DialogActions } from '@/components/ui';
import { PrimaryButton, SecondaryButton } from '@/components/ui/buttons';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { usePendingConsents } from '@/api/consent/usePendingConsents';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { useEndImpersonation } from '@/api/platform/useEndImpersonation';
import { confirmLeaving } from '@/hooks/useUnsavedChangesGuard';
import { ConsentModal } from '@/modals/ConsentModal/ConsentModal';
import { MemberOrgSwitcherModal } from './MemberOrgSwitcherModal';

/**
 * Shell-mounted, always-on gate for APP_WIDE consent notices (e.g. a ToS
 * update). Unlike useConsentGate (feature-scoped, opt-in per surface), this
 * has no local ack sentinel — it just reflects server state, so the modal
 * stays up until the acknowledge mutation succeeds and the pending-query
 * invalidation drops the notice from the list.
 *
 * WEB-BUG-022 class audit: fails CLOSED (a non-dismissable placeholder) on a
 * pending-consents fetch error, mirroring useConsentGate's contract. Prior to
 * this fix an error left `data` undefined, `notice` fell through to `null`,
 * and the gate rendered nothing — the exact same fail-open gap named in
 * WEB-BUG-022, just for this variant's own consumer of usePendingConsents.
 * (Not gating on isLoading here too: unlike useConsentGate, which already had
 * a loading branch this fix mirrors, this component previously had none, and
 * react-query's default retries mean isError only fires after those are
 * exhausted — a real failure, not a one-off blip — so a loading placeholder
 * on every mount is left out of scope for this fix.)
 *
 * Review follow-up: the fail-closed placeholder must not be a dead end — a
 * user stuck behind it with no way out (no-op onClose, no retry) is a UX
 * regression on its own. Retry re-runs the same query (react-query's default
 * retries already exhausted before isError ever fires, so this is a genuine
 * user-initiated attempt, not a redundant one); logout is the escape hatch
 * for someone who can't clear the error client-side. The fail-closed posture
 * itself is unchanged — no path here renders the gated app shell while
 * isError is true.
 */
export function AppWideConsentGate() {
  const { t } = useTranslation(['errors', 'common', 'consent', 'platform']);
  const logout = useAuthStore((s) => s.logout);
  const orgId = useActiveOrgId();
  const { data: pending, isError, isFetching, refetch } = usePendingConsents(orgId);
  const userPermissions = useAuthStore((s) => s.userPermissions);
  const isImpersonating = Boolean(useImpersonationCurrent().data?.session);
  const endImpersonation = useEndImpersonation();
  const navigate = useNavigate();
  // For this organization only: it closes itself when the user has chosen another one.
  const [switchingFrom, setSwitchingFrom] = useState<string | null>(null);

  if (!orgId) return null;

  const logoutButton = (
    <SecondaryButton
      onClick={() => {
        if (confirmLeaving()) void logout();
      }}
    >
      {t('common:menu.logout')}
    </SecondaryButton>
  );

  if (isError) {
    return (
      <Dialog open onClose={() => {}}>
        <DialogTitle>{t('errors:generic')}</DialogTitle>
        <DialogActions>
          {logoutButton}
          <PrimaryButton onClick={() => void refetch()}>{t('common:actions.retry')}</PrimaryButton>
        </DialogActions>
      </Dialog>
    );
  }

  const notice = pending?.find((n) => n.gateType === ConsentGateTypeENUM.APP_WIDE && !n.satisfied) ?? null;
  if (!notice) return null;

  // No onCancel — this variant is blocking; the modal disallows ESC/backdrop
  // dismissal and the pending refetch after ack is what removes it.
  // It covers the top bar and the sidebar, so it has their ways out itself (web-011-02, web-028-08).
  if (switchingFrom === orgId) {
    return <MemberOrgSwitcherModal open onClose={() => setSwitchingFrom(null)} currentOrgId={orgId} />;
  }
  const memberOf = new Set(userPermissions.flatMap((e) => (e.organizationId ? [e.organizationId] : [])));
  const waysOut = (
    <>
      {logoutButton}
      {isImpersonating ? (
        <SecondaryButton
          disabled={endImpersonation.isPending}
          onClick={() => {
            if (confirmLeaving()) endImpersonation.mutate(); // it loads the page anew
          }}
        >
          {t('platform:impersonationBlock.endButton')}
        </SecondaryButton>
      ) : !memberOf.has(orgId) ? (
        <SecondaryButton onClick={() => void navigate('/admin/organizations')}>{t('consent:modal.leaveOrganization')}</SecondaryButton>
      ) : (
        memberOf.size > 1 && (
          <SecondaryButton onClick={() => setSwitchingFrom(orgId)}>{t('common:orgSwitcher.member.title')}</SecondaryButton>
        )
      )}
      {!notice.canSign && (
        <SecondaryButton disabled={isFetching} onClick={() => void refetch()}>{t('consent:modal.checkAgain')}</SecondaryButton>
      )}
    </>
  );
  return <ConsentModal notice={notice} orgId={orgId} open onAcknowledged={() => {}} waysOut={waysOut} />;
}
