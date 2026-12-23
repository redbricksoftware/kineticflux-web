import { useTranslation } from 'react-i18next';
import { AppLink } from '@/components/ui';
import type { PlatformCostUsageOrgRowDTO } from '@/api/platform/platformCostUsage.types';
import { UsdTotal } from '@/components/common/UsdTotal';
import { formatDurationMs } from '@/lib/format/duration';

interface Props {
  rows: PlatformCostUsageOrgRowDTO[];
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleString();
}

export function PerOrgCostTable({ rows }: Props) {
  const { t } = useTranslation('platform-cost-usage');
  return (
    <section className="rounded-lg border border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900">
      <header className="border-b border-zinc-200 px-4 py-3 dark:border-white/10">
        <h3 className="text-sm font-medium">{t('orgs.heading')}</h3>
      </header>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-zinc-500">{t('orgs.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wider text-zinc-500 dark:border-white/10">
                <th className="px-4 py-2 font-medium">{t('orgs.col.org')}</th>
                <th className="px-4 py-2 font-medium text-right">{t('orgs.col.spend24h')}</th>
                <th className="px-4 py-2 font-medium text-right">{t('orgs.col.spend7d')}</th>
                <th className="px-4 py-2 font-medium text-right">{t('orgs.col.events7d')}</th>
                <th className="px-4 py-2 font-medium text-right">{t('orgs.col.compute24h')}</th>
                <th className="px-4 py-2 font-medium text-right">{t('orgs.col.compute7d')}</th>
                <th className="px-4 py-2 font-medium">{t('orgs.col.lastEvent')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.organizationId} className="border-b border-zinc-200 last:border-b-0 hover:bg-zinc-50 dark:border-white/5 dark:hover:bg-zinc-800">
                  <td className="px-4 py-2">
                    {r.organizationName ? (
                      <AppLink href={`/admin/organizations/${r.organizationId}`} className="font-medium">
                        {r.organizationName}
                      </AppLink>
                    ) : (
                      <span className="text-zinc-500 italic" title={t('orgs.deletedOrg')}>
                        {r.organizationId}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums"><UsdTotal cents={r.spend24hCents} unknownEvents={r.unknownCostEventCount24h} /></td>
                  <td className="px-4 py-2 text-right tabular-nums"><UsdTotal cents={r.spend7dCents} unknownEvents={r.unknownCostEventCount7d} /></td>
                  <td className="px-4 py-2 text-right tabular-nums text-zinc-500">{r.eventCount7d}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatDurationMs(r.computeMs24h)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatDurationMs(r.computeMs7d)}</td>
                  <td className="px-4 py-2 text-zinc-500" title={r.lastEventAt ?? ''}>
                    {r.lastEventAt ? fmtTime(r.lastEventAt) : t('orgs.noLastEvent')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
