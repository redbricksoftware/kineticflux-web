import { useTranslation } from 'react-i18next';
import { usePlatformConnectorVendorHealth } from '@/api/platform/usePlatformConnectorVendorHealth';
import { VendorKpiCards } from './VendorKpiCards';
import { VendorBreakdownTable } from './VendorBreakdownTable';
import { RecentVendorFailuresTable } from './RecentVendorFailuresTable';

export function PlatformConnectorVendorHealthPage() {
  const { t } = useTranslation('platform-connector-vendor-health');
  const { data, isLoading, isError } = usePlatformConnectorVendorHealth();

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

      <VendorKpiCards kpi={data.kpi} />
      <VendorBreakdownTable vendors={data.vendors} />
      <RecentVendorFailuresTable rows={data.recentFailures} />
    </div>
  );
}
