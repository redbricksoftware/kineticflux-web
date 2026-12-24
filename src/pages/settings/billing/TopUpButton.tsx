import { useTranslation } from 'react-i18next';
import { useTopUpSession } from '@/api/billing/useBilling';
import { messageFor } from '@/lib/httpError';
import { isSafeHostedUrl } from '@/lib/isSafeSignedUrl';
import { PrimaryButton, useToast } from '@/components/ui';

export interface TopUpButtonProps {
  orgId: string;
  /** Suspended orgs can't self-heal by buying more credits — the fix is
   * resolving payment via `ManageBillingButton` first. Callers disable via
   * this prop rather than the hook itself so the button stays a pure,
   * testable presentational wrapper around the mutation. */
  disabled?: boolean;
}

/**
 * Mints a Stripe top-up Checkout session and redirects the browser to it.
 * Never touches card data — the response `url` is a server-minted,
 * Stripe-hosted redirect (svc `POST .../billing/top-up-session`).
 */
export function TopUpButton({ orgId, disabled = false }: TopUpButtonProps) {
  const { t } = useTranslation('settings');
  const topUp = useTopUpSession(orgId);
  const toast = useToast();

  async function handleClick() {
    const returnPath = `${window.location.origin}${window.location.pathname}`;
    try {
      const { url } = await topUp.mutateAsync({
        successUrl: `${returnPath}?billing=success`,
        cancelUrl: `${returnPath}?billing=canceled`,
      });
      if (!isSafeHostedUrl(url, ['stripe.com'])) throw new Error('Untrusted billing redirect URL');
      window.location.assign(url);
    } catch (err) {
      toast.error(t('billing.topUp.errorTitle'), messageFor(err, t));
    }
  }

  return (
    <PrimaryButton type="button" disabled={disabled || topUp.isPending} onClick={() => void handleClick()}>
      {topUp.isPending ? t('billing.topUp.pending') : t('billing.topUp.cta')}
    </PrimaryButton>
  );
}
