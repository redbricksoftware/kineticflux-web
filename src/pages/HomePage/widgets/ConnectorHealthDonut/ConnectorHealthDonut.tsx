import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useConnectorHealth } from '@/api/dashboard/useConnectorHealth';
import { EmptyMessage, ErrorBanner, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';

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

  const slices = useMemo(
    () =>
      data
        ? [
            { name: 'Healthy', value: data.healthy },
            { name: 'Degraded', value: data.degraded },
            { name: 'Error', value: data.error },
            { name: 'Paused', value: data.paused },
          ].filter((s) => s.value > 0)
        : [],
    [data],
  );

  return (
    <WidgetCard title={t('dashboard.connectorHealth.title')}>
      <div className="h-48">
        {isLoading && <Skeleton className="h-full w-full" />}
        {isError && <ErrorBanner onRetry={() => void refetch()} message={t('dashboard.connectorHealth.errorLoad')} />}
        {!isLoading && !isError && data && data.total === 0 && <EmptyMessage>{t('dashboard.connectorHealth.emptyConfigured')}</EmptyMessage>}
        {!isLoading && !isError && data && data.total > 0 && (
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 100, height: 192 }}>
            <PieChart>
              <Pie data={slices} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={2}>
                {slices.map((s) => (
                  <Cell key={s.name} fill={COLORS[s.name as keyof typeof COLORS]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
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
