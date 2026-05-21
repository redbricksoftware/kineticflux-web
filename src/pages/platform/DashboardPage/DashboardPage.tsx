import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCrossOrgDashboard, type DashboardWindow } from '@/api/platform/useCrossOrgDashboard';

function formatMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatNumber(n: number): string {
  return n.toLocaleString();
}

interface KpiTileProps {
  label: string;
  value: string;
}

function KpiTile({ label, value }: KpiTileProps) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <p className="text-xs text-muted-foreground uppercase tracking-wide">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export function DashboardPage() {
  const { t } = useTranslation('platform');
  const [selectedWindow, setSelectedWindow] = useState<DashboardWindow>('24h');
  const { data, isLoading, isError } = useCrossOrgDashboard(selectedWindow);

  if (isLoading) return <div className="text-sm text-muted-foreground">{t('common.loading')}</div>;
  if (isError || !data) return <div className="text-sm text-red-600">{t('common.error')}</div>;

  const { kpis, runsOverTime, topOrgs } = data;

  const maxBarTotal = runsOverTime.reduce(
    (max, row) => Math.max(max, row.success + row.failure),
    1,
  );

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t('dashboard.title')}</h1>
        <select
          value={selectedWindow}
          onChange={(e) => setSelectedWindow(e.target.value as DashboardWindow)}
          className="rounded border px-2 py-1 text-sm"
          aria-label={t('dashboard.title')}
        >
          <option value="24h">{t('dashboard.window.24h')}</option>
          <option value="7d">{t('dashboard.window.7d')}</option>
          <option value="30d">{t('dashboard.window.30d')}</option>
        </select>
      </header>

      <section
        className="grid grid-cols-2 gap-4 md:grid-cols-4"
        aria-label={t('dashboard.kpi.runs')}
      >
        <KpiTile label={t('dashboard.kpi.runs')} value={formatNumber(kpis.runsTotal)} />
        <KpiTile label={t('dashboard.kpi.failed')} value={formatNumber(kpis.runsFailed)} />
        <KpiTile
          label={t('dashboard.kpi.activeOrgs')}
          value={`${formatNumber(kpis.activeOrgs)} / ${formatNumber(kpis.totalOrgs)}`}
        />
        <KpiTile label={t('dashboard.kpi.p95Latency')} value={formatMs(kpis.runP95Ms)} />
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
                  <span className="w-36 shrink-0 text-muted-foreground tabular-nums">
                    {new Date(row.at).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <span className="flex h-4 flex-1 overflow-hidden rounded-sm bg-muted">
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
                  <span className="w-12 shrink-0 text-right tabular-nums text-muted-foreground">
                    {formatNumber(total)}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-medium">{t('dashboard.topOrgs')}</h2>
          <button type="button" className="text-sm text-primary hover:underline">
            {t('dashboard.viewAll')}
          </button>
        </div>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 font-medium">{t('dashboard.topOrgsColumn.name')}</th>
                <th className="px-4 py-2 font-medium">{t('dashboard.topOrgsColumn.externalId')}</th>
                <th className="px-4 py-2 text-right font-medium">
                  {t('dashboard.kpi.runs')}
                </th>
                <th className="px-4 py-2 text-right font-medium">
                  {t('dashboard.kpi.failed')}
                </th>
                <th className="px-4 py-2 text-right font-medium">
                  {t('dashboard.kpi.p95Latency')}
                </th>
              </tr>
            </thead>
            <tbody>
              {topOrgs.map((org) => (
                <tr
                  key={org.organizationId}
                  className="border-b last:border-0 hover:bg-muted/30"
                >
                  <td className="px-4 py-2 font-medium">{org.name}</td>
                  <td className="px-4 py-2 text-muted-foreground">
                    {org.externalOrgId ?? '—'}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatNumber(org.runsTotal)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatNumber(org.runsFailed)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatMs(org.runP95Ms)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
