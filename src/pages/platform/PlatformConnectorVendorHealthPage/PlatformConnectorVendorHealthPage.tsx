import { useTranslation } from 'react-i18next';
import { usePlatformConnectorVendorHealth } from '@/api/platform/usePlatformConnectorVendorHealth';
import { VendorKpiCards } from './VendorKpiCards';
import { VendorBreakdownTable } from './VendorBreakdownTable';
import { RecentVendorFailuresTable } from './RecentVendorFailuresTable';
import { PageHeader, LoadingState, ErrorState } from '@/components/ui';

export function PlatformConnectorVendorHealthPage() {
  const { t } = useTranslation('platform-connector-vendor-health');
  const { data, isLoading, isError } = usePlatformConnectorVendorHealth();

  if (isLoading) {
    return <LoadingState label={t('loading')} />;
  }
  if (isError || !data) {
    return <ErrorState title={t('loadError')} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} />
      <VendorKpiCards kpi={data.kpi} />
      <VendorBreakdownTable vendors={data.vendors} />
      <RecentVendorFailuresTable rows={data.recentFailures} />
    </div>
  );
}
