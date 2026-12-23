import { useTranslation } from 'react-i18next';
import { useCreditBalance } from '@/api/credits/useCreditBalance';
import { formatCredits } from '@/lib/format/credits';
import { AppLink, Text } from '@/components/ui';

export interface CreditBalanceSummaryProps {
  orgId: string;
}

/**
 * One-line credit balance for the Billing tab, with a link to Usage.
 *
 * Billing used to embed a SECOND full `CreditMeter` — the same progress bar and
 * run-out projection the Usage tab already owns. Under FLUX-UX-2's tab re-cut
 * Usage answers "what did we spend?" and Billing answers "what are our terms?",
 * so the meter lives in one place and this is the pointer to it.
 */
export function CreditBalanceSummary({ orgId }: CreditBalanceSummaryProps) {
  const { t } = useTranslation('settings');
  const { data, isLoading, isError } = useCreditBalance(orgId);

  // A balance line is supporting context on this page, not its subject. A
  // spinner or error card for it would be louder than the thing it reports, so
  // both states simply render nothing and the page stays about billing terms.
  if (isLoading || isError || !data?.configured) return null;

  return (
    <Text className="text-sm">
      {t('billing.creditSummary.line', {
        remaining: formatCredits(data.remainingCredits),
        // Top-ups and rollover are part of what remains.
        granted: formatCredits(data.grantedCredits),
      })}{' '}
      <AppLink href={`/organizations/${orgId}/settings/usage`}>
        {t('billing.creditSummary.viewUsage')}
      </AppLink>
    </Text>
  );
}
