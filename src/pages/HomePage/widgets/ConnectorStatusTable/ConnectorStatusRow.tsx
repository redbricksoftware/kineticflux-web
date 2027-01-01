import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { ConnectorStatusRowDTO } from '@kineticflux/shared-dto/dashboard/connectorStatusRow.dto';
import { ConnectorHealthStatusENUM } from '@kineticflux/shared-dto/enums/index';
import { cn } from '@/lib/utils';

const STATUS_COLORS: Record<ConnectorHealthStatusENUM, string> = {
  [ConnectorHealthStatusENUM.HEALTHY]: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  [ConnectorHealthStatusENUM.DEGRADED]: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  [ConnectorHealthStatusENUM.ERROR]: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  [ConnectorHealthStatusENUM.PAUSED]: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
};

const STATUS_KEYS: Record<ConnectorHealthStatusENUM, string> = {
  [ConnectorHealthStatusENUM.HEALTHY]: 'dashboard.health.healthy',
  [ConnectorHealthStatusENUM.DEGRADED]: 'dashboard.health.degraded',
  [ConnectorHealthStatusENUM.ERROR]: 'dashboard.health.error',
  [ConnectorHealthStatusENUM.PAUSED]: 'dashboard.health.paused',
};

interface Props {
  row: ConnectorStatusRowDTO;
}

export function ConnectorStatusRow({ row }: Props) {
  const { t, i18n } = useTranslation('common');
  const locale = i18n.language || undefined;
  const nav = useNavigate();
  const handleNav = () => nav(`/flows?connector=${encodeURIComponent(row.vendor)}`);
  return (
    <tr
      role="button"
      tabIndex={0}
      onClick={handleNav}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleNav(); } }}
      className="cursor-pointer border-b border-border last:border-0 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
    >
      <td className="px-4 py-2.5 font-medium text-fg">
        {row.vendor === 'generic' || row.displayName.toLowerCase() === 'generic'
          ? t('dashboard.connectorStatus.builtIn')
          : row.displayName}
      </td>
      <td className="px-4 py-2.5">
        <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium', STATUS_COLORS[row.status])}>
          {t(STATUS_KEYS[row.status])}
        </span>
      </td>
      <td className="px-4 py-2.5 text-right tabular-nums text-muted-fg">
        {new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(row.errorRatePct)}%
      </td>
      <td className="px-4 py-2.5 text-right tabular-nums text-muted-fg">{row.p50LatencyMs == null ? '—' : `${new Intl.NumberFormat(locale).format(row.p50LatencyMs)}ms`}</td>
      <td className="px-4 py-2.5 text-right tabular-nums text-muted-fg">{row.totalRuns.toLocaleString(locale)}</td>
    </tr>
  );
}
