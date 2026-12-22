import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Chart } from '@tanstack/charts/react';
import type { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import { useConnectorHealth } from '@/api/dashboard/useConnectorHealth';
import { EmptyMessage, ErrorBanner, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';
import { buildConnectorHealthDefinition } from './connectorHealthDefinition';

interface Props {
  orgId: string;
  range: TimeRangeENUM;
}

const COLORS = {
  Healthy: '#16a34a',
  Degraded: '#f59e0b',
  Error: '#dc2626',
  Paused: '#9ca3af',
};

export function ConnectorHealthDonut({ orgId, range }: Props) {
  const { t } = useTranslation('common');
  const { data, isLoading, isError, refetch } = useConnectorHealth(orgId, range);

  const definition = useMemo(
    () =>
      buildConnectorHealthDefinition(
        data
          ? [
              { label: t('dashboard.health.healthy'), value: data.healthy, color: COLORS.Healthy },
              { label: t('dashboard.health.degraded'), value: data.degraded, color: COLORS.Degraded },
              { label: t('dashboard.health.error'), value: data.error, color: COLORS.Error },
              { label: t('dashboard.health.paused'), value: data.paused, color: COLORS.Paused },
            ]
          : [],
      ),
    [data, t],
  );

  return (
    <WidgetCard title={t('dashboard.connectorHealth.title')}>
      <div className="h-48">
        {isLoading && <Skeleton className="h-full w-full" />}
        {isError && <ErrorBanner onRetry={() => void refetch()} message={t('dashboard.connectorHealth.errorLoad')} />}
        {!isLoading && !isError && data && data.total === 0 && <EmptyMessage>{t('dashboard.connectorHealth.emptyConfigured')}</EmptyMessage>}
        {!isLoading && !isError && data && data.total > 0 && (
          <Chart definition={definition} height={192} ariaLabel={t('dashboard.connectorHealth.title')} />
        )}
      </div>
      {data && data.total > 0 && (
        <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-xs text-muted-fg">
          <div><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: COLORS.Healthy }} /> {t('dashboard.health.healthy')} {data.healthy}</div>
          <div><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: COLORS.Degraded }} /> {t('dashboard.health.degraded')} {data.degraded}</div>
          <div><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: COLORS.Error }} /> {t('dashboard.health.error')} {data.error}</div>
          <div><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: COLORS.Paused }} /> {t('dashboard.health.paused')} {data.paused}</div>
        </div>
      )}
    </WidgetCard>
  );
}
