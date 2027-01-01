import { useTranslation } from 'react-i18next';
import type { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import { useConnectorStatus } from '@/api/dashboard/useConnectorStatus';
import { EmptyMessage, WidgetError, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';
import { ConnectorStatusRow } from './ConnectorStatusRow';

interface Props {
  orgId: string;
  range: TimeRangeENUM;
}

export function ConnectorStatusTable({ orgId, range }: Props) {
  const { t } = useTranslation('common');
  const query = useConnectorStatus(orgId, range);
  const { data, isLoading } = query;

  return (
    <WidgetCard
      title={t('dashboard.connectorStatus.title')}
      subtitle={t('dashboard.connectorStatus.subtitle')}
    >
      {isLoading && (
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}
      <WidgetError query={query} message={t('dashboard.connectorStatus.errorLoad')} />
      {data && data.length === 0 && <EmptyMessage>{t('dashboard.connectorStatus.empty')}</EmptyMessage>}
      {data && data.length > 0 && (
        <div className="overflow-x-auto rounded border border-border">
          <table className="w-full min-w-[360px] text-sm">
            <thead>
              <tr className="border-b border-border bg-muted text-left text-xs font-medium text-muted-fg">
                <th className="px-4 py-2.5">{t('dashboard.connectorStatus.column.connector')}</th>
                <th className="px-4 py-2.5">{t('dashboard.connectorStatus.column.status')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.connectorStatus.column.errorRate')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.connectorStatus.column.p50')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.connectorStatus.column.runs')}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <ConnectorStatusRow key={row.vendor} row={row} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </WidgetCard>
  );
}
