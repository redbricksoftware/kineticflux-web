import { useTranslation } from 'react-i18next';
import { usePlatformCostUsage } from '@/api/platform/usePlatformCostUsage';
import { CostKpiCards } from './CostKpiCards';
import { PerOrgCostTable } from './PerOrgCostTable';
import { TopSpendersStrip } from './TopSpendersStrip';
import { PageHeader, LoadingState, ErrorState } from '@/components/ui';

export function PlatformCostUsagePage() {
  const { t } = useTranslation('platform-cost-usage');
  const { data, isLoading, isError } = usePlatformCostUsage();

  if (isLoading) {
    return <LoadingState label={t('loading')} />;
  }
  if (isError || !data) {
    return <ErrorState title={t('loadError')} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} />
      <CostKpiCards kpi={data.kpi} />
      <PerOrgCostTable rows={data.orgs} />
      <TopSpendersStrip rows={data.topSpenders} />
    </div>
  );
}
