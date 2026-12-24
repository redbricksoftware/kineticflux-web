import { useTranslation } from 'react-i18next';
import { useManageBillingPortal } from '@/api/billing/useBilling';
import { messageFor } from '@/lib/httpError';
import { isSafeHostedUrl } from '@/lib/isSafeSignedUrl';
import { SecondaryButton, useToast } from '@/components/ui';

export interface ManageBillingButtonProps {
  orgId: string;
}

/**
 * Mints a Stripe Customer Portal session and redirects the browser to it —
 * card updates, invoice self-service, and cancellation all happen inside
 * Stripe's hosted portal, never in our own UI (svc `POST .../billing/portal-session`).
 */
export function ManageBillingButton({ orgId }: ManageBillingButtonProps) {
  const { t } = useTranslation('settings');
  const portal = useManageBillingPortal(orgId);
  const toast = useToast();

  async function handleClick() {
    try {
      const { url } = await portal.mutateAsync({ returnUrl: window.location.href });
      if (!isSafeHostedUrl(url, ['stripe.com'])) throw new Error('Untrusted billing portal URL');
      window.location.assign(url);
    } catch (err) {
      toast.error(t('billing.manage.errorTitle'), messageFor(err, t));
    }
  }

  return (
    <SecondaryButton type="button" disabled={portal.isPending} onClick={() => void handleClick()}>
      {portal.isPending ? t('billing.manage.pending') : t('billing.manage.cta')}
    </SecondaryButton>
  );
}
