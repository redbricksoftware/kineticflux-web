import { useTranslation } from 'react-i18next';
import { usePlatformWebhookDeliverability } from '@/api/platform/usePlatformWebhookDeliverability';
import { InboundKpiCards } from './InboundKpiCards';
import { InboundHourlyChart } from './InboundHourlyChart';
import { VendorBreakdownTable } from './VendorBreakdownTable';
import { OutboundDlqTable } from './OutboundDlqTable';
import { PageHeader, LoadingState } from '@/components/ui';
import { LoadFailed, RefreshFailed } from '../queryStates';

export function PlatformWebhookDeliverabilityPage() {
  const { t } = useTranslation('platform-webhook-deliverability');
  const query = usePlatformWebhookDeliverability();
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

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">{t('inbound.heading')}</h2>
        <InboundKpiCards kpi={data.inboundKpi} />
        <InboundHourlyChart hourly={data.inboundHourly} />
      </section>

      <VendorBreakdownTable vendors={data.vendors} />
      <OutboundDlqTable rows={data.outboundDlq} />
    </div>
  );
}
