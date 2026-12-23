import { useTranslation } from 'react-i18next';
import { usePlatformConnectorVendorHealth } from '@/api/platform/usePlatformConnectorVendorHealth';
import { VendorKpiCards } from './VendorKpiCards';
import { VendorBreakdownTable } from './VendorBreakdownTable';
import { RecentVendorFailuresTable } from './RecentVendorFailuresTable';
import { PageHeader, LoadingState } from '@/components/ui';
import { LoadFailed, RefreshFailed } from '../queryStates';

export function PlatformConnectorVendorHealthPage() {
  const { t } = useTranslation('platform-connector-vendor-health');
  const query = usePlatformConnectorVendorHealth();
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
      <VendorKpiCards kpi={data.kpi} />
      <VendorBreakdownTable vendors={data.vendors} />
      <RecentVendorFailuresTable rows={data.recentFailures} />
    </div>
  );
}
