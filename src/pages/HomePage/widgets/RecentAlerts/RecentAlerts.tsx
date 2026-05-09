import { useDashboardAlerts } from '@/api/dashboard/useDashboardAlerts';
import { EmptyMessage, ErrorBanner, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';
import { AlertRow } from './AlertRow';

interface Props {
  orgId: string;
}

/**
 * Recent alerts widget — last 1h fixed window per spec §5.A widget 5.
 * Sources from the Alert entity (Alert P1 already shipped — see spec §11 Q1).
 */
export function RecentAlerts({ orgId }: Props) {
  const { data, isLoading, isError, refetch } = useDashboardAlerts(orgId);

  return (
    <WidgetCard title="Recent alerts" headerExtra={<span className="text-[10px] uppercase tracking-wide text-muted-fg">Last 1h</span>}>
      {isLoading && (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      )}
      {isError && <ErrorBanner onRetry={() => void refetch()} message="Couldn't load alerts." />}
      {!isLoading && !isError && data && data.length === 0 && <EmptyMessage>No active alerts. ✓</EmptyMessage>}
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
