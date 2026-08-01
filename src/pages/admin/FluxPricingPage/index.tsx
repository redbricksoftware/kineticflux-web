import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/ui';
import { usePeg } from '@/api/flux/useFluxPricing';
import { RequireAuthReady } from '@/auth/guards/RequireAuthReady';
import { PegPanel } from './PegPanel';
import { TierRateForm } from './TierRateForm';

/**
 * PLATFORM_ADMIN Flux Credit pricing authoring screen (credit-core plan
 * Task 18b, the last Workstream-A task): the credit peg + the tier-rate
 * authoring form with a live 4-column margin readout (spec §7).
 */
export function FluxPricingPage() {
  return (
    <RequireAuthReady>
      <FluxPricingContent />
    </RequireAuthReady>
  );
}

// usePeg() lives here (not in FluxPricingPage) so RequireAuthReady delays the
// query itself, not just the JSX that consumes its result.
function FluxPricingContent() {
  const { t } = useTranslation('flux');
  const { data: peg } = usePeg();
  const creditValueMicroCents = peg ? Number(peg.creditValueMicroCents) : null;

  return (
    <div className="space-y-6 p-6">
      <PageHeader title={t('pricing.title')} description={t('pricing.pageSubtitle')} />
      <PegPanel />
      <TierRateForm creditValueMicroCents={creditValueMicroCents} />
    </div>
  );
}
