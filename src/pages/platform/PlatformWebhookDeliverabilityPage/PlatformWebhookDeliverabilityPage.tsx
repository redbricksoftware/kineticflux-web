import { useTranslation } from 'react-i18next';
import { usePlatformWebhookDeliverability } from '@/api/platform/usePlatformWebhookDeliverability';
import { InboundKpiCards } from './InboundKpiCards';
import { InboundHourlyChart } from './InboundHourlyChart';
import { VendorBreakdownTable } from './VendorBreakdownTable';
import { OutboundDlqTable } from './OutboundDlqTable';

export function PlatformWebhookDeliverabilityPage() {
  const { t } = useTranslation('platform-webhook-deliverability');
  const { data, isLoading, isError } = usePlatformWebhookDeliverability();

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

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-fg">{t('inbound.heading')}</h2>
        <InboundKpiCards kpi={data.inboundKpi} />
        <InboundHourlyChart hourly={data.inboundHourly} />
      </section>

      <VendorBreakdownTable vendors={data.vendors} />
      <OutboundDlqTable rows={data.outboundDlq} />
    </div>
  );
}
