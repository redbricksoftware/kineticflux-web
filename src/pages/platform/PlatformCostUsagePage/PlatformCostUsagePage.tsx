import { useTranslation } from 'react-i18next';
import { usePlatformCostUsage } from '@/api/platform/usePlatformCostUsage';
import { CostKpiCards } from './CostKpiCards';
import { PerOrgCostTable } from './PerOrgCostTable';
import { TopSpendersStrip } from './TopSpendersStrip';

export function PlatformCostUsagePage() {
  const { t } = useTranslation('platform-cost-usage');
  const { data, isLoading, isError } = usePlatformCostUsage();

  if (isLoading) {
    return <p className="p-6 text-sm text-muted-fg">{t('loading')}</p>;
  }
  if (isError || !data) {
    return <p className="p-6 text-sm text-red-600 dark:text-red-400">{t('loadError')}</p>;
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <header>
        <h1 className="text-xl font-semibold text-fg">{t('title')}</h1>
      </header>

      <CostKpiCards kpi={data.kpi} />
      <PerOrgCostTable rows={data.orgs} />
      <TopSpendersStrip rows={data.topSpenders} />
    </div>
  );
}
