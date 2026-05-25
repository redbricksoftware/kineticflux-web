import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { PlatformCostUsageOrgRowDTO } from '@/api/platform/platformCostUsage.types';
import { formatUsdCents } from '@/lib/format/money';

interface Props {
  rows: PlatformCostUsageOrgRowDTO[];
}

function barWidthPct(value: string, top: string): number {
  const t = Number(top);
  if (!t) return 0;
  const v = Number(value);
  return Math.min(100, Math.max(0, (v / t) * 100));
}

export function TopSpendersStrip({ rows }: Props) {
  const { t } = useTranslation('platform-cost-usage');
  if (rows.length === 0) {
    return (
      <section className="rounded-lg border border-border bg-card">
        <header className="border-b border-border px-4 py-3">
          <h3 className="text-sm font-medium text-fg">{t('top.heading')}</h3>
        </header>
        <p className="px-4 py-8 text-center text-sm text-muted-fg">{t('top.empty')}</p>
      </section>
    );
  }
  const topSpend = rows[0]!.spend7dCents;
  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h3 className="text-sm font-medium text-fg">{t('top.heading')}</h3>
      </header>
      <ol className="divide-y divide-border">
        {rows.map((r) => {
          const widthPct = barWidthPct(r.spend7dCents, topSpend);
          const inner = (
            <div className="flex flex-col gap-1 px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium text-fg truncate">
                  {r.organizationName ?? r.organizationId}
                </span>
                <span className="tabular-nums text-fg font-semibold">
                  {formatUsdCents(r.spend7dCents)}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary"
                  style={{ width: `${widthPct}%` }}
                />
              </div>
            </div>
          );
          return (
            <li key={r.organizationId} className="hover:bg-muted">
              {r.organizationName ? (
                <Link
                  to={`/platform/organizations/${r.organizationId}`}
                  className="block"
                >
                  {inner}
                </Link>
              ) : (
                <div title={t('orgs.deletedOrg')}>{inner}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
