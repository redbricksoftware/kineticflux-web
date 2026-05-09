import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useConnectorStatus } from '@/api/dashboard/useConnectorStatus';
import { EmptyMessage, ErrorBanner, Skeleton, WidgetCard } from '@/pages/HomePage/widgets/WidgetCard';
import { ConnectorStatusRow } from './ConnectorStatusRow';

interface Props {
  orgId: string;
  range: TimeRangeENUM;
}

/**
 * Per-vendor status table — see spec §5.A widget 4.
 *
 * v1 ships as a plain table (no virtualization). 50-row caps in the v1
 * dataset are well below any virtualization threshold per spec §6.
 */
export function ConnectorStatusTable({ orgId, range }: Props) {
  const { data, isLoading, isError, refetch } = useConnectorStatus(orgId, range);

  return (
    <WidgetCard title="Connector status">
      {isLoading && (
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}
      {isError && <ErrorBanner onRetry={() => void refetch()} message="Couldn't load connector status." />}
      {!isLoading && !isError && data && data.length === 0 && <EmptyMessage>No connector activity in this window.</EmptyMessage>}
      {!isLoading && !isError && data && data.length > 0 && (
        <div className="overflow-hidden rounded border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted text-left text-xs font-medium text-muted-fg">
                <th className="px-4 py-2.5">Connector</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Error rate</th>
                <th className="px-4 py-2.5 text-right">p50 latency</th>
                <th className="px-4 py-2.5 text-right">Runs</th>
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
