import { useTranslation } from 'react-i18next';
import { useDashboardAlerts } from '@/api/dashboard/useDashboardAlerts';
import { EmptyMessage, ErrorBanner, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';
import { AlertRow } from './AlertRow';

interface Props {
  orgId: string;
}

export function RecentAlerts({ orgId }: Props) {
  const { t } = useTranslation('common');
  const { data, isLoading, isError, refetch } = useDashboardAlerts(orgId);

  return (
    <WidgetCard
      title={t('dashboard.recentAlerts.title')}
      headerExtra={<span className="text-[10px] uppercase tracking-wide text-muted-fg">{t('dashboard.recentAlerts.last1h')}</span>}
    >
      {isLoading && (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      )}
      {isError && <ErrorBanner onRetry={() => void refetch()} message={t('dashboard.recentAlerts.errorLoad')} />}
      {!isLoading && !isError && data && data.length === 0 && <EmptyMessage>{t('dashboard.recentAlerts.empty')}</EmptyMessage>}
      {!isLoading && !isError && data && data.length > 0 && (
        <div className="-mx-2">
          {data.map((a) => (
            <AlertRow key={a.alertId} alert={a} />
          ))}
        </div>
      )}
    </WidgetCard>
  );
}
