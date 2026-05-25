import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { PlatformCostUsageOrgRowDTO } from '@/api/platform/platformCostUsage.types';
import { formatUsdCents } from '@/lib/format/money';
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
    <section className="rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h3 className="text-sm font-medium text-fg">{t('orgs.heading')}</h3>
      </header>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-fg">{t('orgs.empty')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-fg">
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
              <tr key={r.organizationId} className="border-b border-border last:border-b-0 hover:bg-muted">
                <td className="px-4 py-2">
                  {r.organizationName ? (
                    <Link
                      to={`/platform/organizations/${r.organizationId}`}
                      className="text-link hover:underline font-medium"
                    >
                      {r.organizationName}
                    </Link>
                  ) : (
                    <span className="text-muted-fg italic" title={t('orgs.deletedOrg')}>
                      {r.organizationId}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{formatUsdCents(r.spend24hCents)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatUsdCents(r.spend7dCents)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-muted-fg">{r.eventCount7d}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatDurationMs(r.computeMs24h)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatDurationMs(r.computeMs7d)}</td>
                <td className="px-4 py-2 text-muted-fg" title={r.lastEventAt ?? ''}>
                  {r.lastEventAt ? fmtTime(r.lastEventAt) : t('orgs.noLastEvent')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
