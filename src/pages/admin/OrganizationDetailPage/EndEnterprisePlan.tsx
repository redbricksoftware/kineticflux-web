import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM, PlanKeyENUM } from '@kineticflux/shared-dto/enums/index';
import { useBillingSubscription } from '@/api/billing/useBilling';
import { useEndEnterprisePlan } from '@/api/credits/useOrgCreditAdmin';
import { useAuthStore } from '@/auth/authStore';
import { DangerConfirmDialog, DeleteButton } from '@/components/ui';
import { messageFor, structuredServerCodeOf } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';

/**
 * Without this, an organization that had an Enterprise deal cannot subscribe to Team online (D74 c).
 * Not every member of staff may read the plan of an organization: for them it is always offered, and
 * changes nothing for one on Team.
 */
export function EndEnterprisePlan({ orgId }: { orgId: string }) {
  const { t } = useTranslation(['admin', 'common', 'errors']);
  const pushAlert = useAlertStore((s) => s.push);
  const canReadPlan = useAuthStore((s) => s.hasPermission(orgId, PermissionENUM.BILLING_MANAGE));
  const { data: subscription } = useBillingSubscription(canReadPlan ? orgId : undefined);
  const end = useEndEnterprisePlan(orgId);
  const [asking, setAsking] = useState(false);

  if (subscription && subscription.planKey !== PlanKeyENUM.ENTERPRISE) return null;

  function confirm() {
    end.mutate(undefined, {
      onSuccess: () => pushAlert({ variant: 'success', title: t('orgDetail.enterprise.ended') }),
      onError: (err) =>
        // The words of this code are for the organization, and send to its billing portal.
        pushAlert({ variant: 'error', title: structuredServerCodeOf(err) === 'SUBSCRIPTION_EXISTS' ? t('orgDetail.enterprise.stillBilled') : messageFor(err, t) }),
      onSettled: () => setAsking(false),
    });
  }

  return (
    <>
      <DeleteButton type="button" onClick={() => setAsking(true)}>{t('orgDetail.enterprise.end')}</DeleteButton>
      <DangerConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={confirm}
        busy={end.isPending}
        title={t('orgDetail.enterprise.confirm.title')}
        description={t('orgDetail.enterprise.confirm.body')}
        confirmLabel={t('orgDetail.enterprise.end')}
        cancelLabel={t('common:actions.cancel')}
      />
    </>
  );
}
