import { useTranslation } from 'react-i18next';
import { usePlatformCostUsage } from '@/api/platform/usePlatformCostUsage';
import { CostKpiCards } from './CostKpiCards';
import { PerOrgCostTable } from './PerOrgCostTable';
import { TopSpendersStrip } from './TopSpendersStrip';
import { PageHeader, LoadingState } from '@/components/ui';
import { LoadFailed, RefreshFailed } from '../queryStates';

export function PlatformCostUsagePage() {
  const { t } = useTranslation('platform-cost-usage');
  const query = usePlatformCostUsage();
  const { data, isLoading } = query;

  if (isLoading) {
    return <LoadingState label={t('loading')} />;
  }
  if (!data) {
    return <LoadFailed query={query} title={t('loadError')} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} />
      <RefreshFailed query={query} />
      <CostKpiCards kpi={data.kpi} />
      <PerOrgCostTable rows={data.orgs} />
      <TopSpendersStrip rows={data.topSpenders} />
    </div>
  );
}
