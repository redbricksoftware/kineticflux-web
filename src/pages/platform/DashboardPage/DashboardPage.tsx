import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCrossOrgDashboard, type CrossOrgDashboard, type DashboardWindow } from '@/api/platform/useCrossOrgDashboard';
import { formatNumber } from '@/i18n/formatters';
import { formatDuration } from '@/lib/format/duration';
import {
  PageHeader,
  LoadingState,
  EmptyState,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  Select,
  Field,
  Label,
} from '@/components/ui';
import { LoadFailed, RefreshFailed } from '../queryStates';

interface KpiTileProps {
  label: string;
  value: string;
}

function KpiTile({ label, value }: KpiTileProps) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-zinc-900">
      <p className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export function DashboardPage() {
  const { t } = useTranslation('platform');
  const [selectedWindow, setSelectedWindow] = useState<DashboardWindow>('24h');
  // The hook keeps the previous window's data while another one loads.
  const query = useCrossOrgDashboard(selectedWindow);

  return (
    <div className="space-y-6" aria-busy={query.isFetching}>
      <PageHeader
        title={t('dashboard.title')}
        actions={
          <Field className="w-40">
            <Label className="sr-only">{t('dashboard.title')}</Label>
            <Select
              value={selectedWindow}
              onChange={(e) => setSelectedWindow(e.target.value as DashboardWindow)}
              aria-label={t('dashboard.title')}
            >
              <option value="24h">{t('dashboard.window.24h')}</option>
              <option value="7d">{t('dashboard.window.7d')}</option>
              <option value="30d">{t('dashboard.window.30d')}</option>
            </Select>
          </Field>
        }
      />

      <RefreshFailed query={query} />
      {query.data !== undefined ? (
        <DashboardData data={query.data} />
      ) : query.isLoading ? (
        <LoadingState label={t('common.loading')} />
      ) : (
        <LoadFailed query={query} />
      )}
    </div>
  );
}

function DashboardData({ data: { kpis, runsOverTime, topOrgs } }: { data: CrossOrgDashboard }) {
  const { t } = useTranslation('platform');
  const maxBarTotal = runsOverTime.reduce(
    (max, row) => Math.max(max, row.success + row.failure),
    1,
  );

  return (
    <>
      <section
        className="grid grid-cols-2 gap-4 md:grid-cols-4"
        aria-label={t('dashboard.kpi.regionLabel')}
      >
        <KpiTile label={t('dashboard.kpi.runs')} value={formatNumber(kpis.runsTotal)} />
        <KpiTile label={t('dashboard.kpi.failed')} value={formatNumber(kpis.runsFailed)} />
        <KpiTile
          label={t('dashboard.kpi.activeOrgs')}
          value={`${formatNumber(kpis.activeOrgs)} / ${formatNumber(kpis.totalOrgs)}`}
        />
        <KpiTile label={t('dashboard.kpi.p95Latency')} value={formatDuration(kpis.runP95Ms)} />
      </section>

      {runsOverTime.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-medium">{t('dashboard.runsOverTime')}</h2>
          <ol className="space-y-1" aria-label={t('dashboard.runsOverTimeChartAriaLabel')}>
            {runsOverTime.map((row) => {
              const total = row.success + row.failure;
              const successPct = total > 0 ? (row.success / maxBarTotal) * 100 : 0;
              const failPct = total > 0 ? (row.failure / maxBarTotal) * 100 : 0;
              return (
                <li key={row.at} className="flex items-center gap-2 text-xs">
                  <span className="w-36 shrink-0 tabular-nums text-zinc-500 dark:text-zinc-400">
                    {new Date(row.at).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <span className="flex h-4 flex-1 overflow-hidden rounded-sm bg-zinc-100 dark:bg-zinc-800">
                    <span
                      className="bg-green-500"
                      style={{ width: `${successPct}%` }}
                      title={t('dashboard.bar.success', { count: row.success })}
                    />
                    <span
                      className="bg-red-500"
                      style={{ width: `${failPct}%` }}
                      title={t('dashboard.bar.failed', { count: row.failure })}
                    />
                  </span>
                  <span className="w-12 shrink-0 text-right tabular-nums text-zinc-500 dark:text-zinc-400">
                    {formatNumber(total)}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-lg font-medium">{t('dashboard.topOrgs')}</h2>
        {topOrgs.length === 0 ? (
          <EmptyState title={t('dashboard.topOrgsEmpty')} />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-white/10">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>{t('dashboard.topOrgsColumn.name')}</TableHeader>
                  <TableHeader>{t('dashboard.topOrgsColumn.externalId')}</TableHeader>
                  <TableHeader className="text-right">{t('dashboard.kpi.runs')}</TableHeader>
                  <TableHeader className="text-right">{t('dashboard.kpi.failed')}</TableHeader>
                  <TableHeader className="text-right">{t('dashboard.kpi.p95Latency')}</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {topOrgs.map((org) => (
                  <TableRow key={org.organizationId}>
                    <TableCell className="font-medium">{org.name}</TableCell>
                    <TableCell className="text-zinc-500 dark:text-zinc-400">
                      {org.externalOrgId ?? '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(org.runsTotal)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(org.runsFailed)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDuration(org.runP95Ms)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </>
  );
}
