import { useTranslation } from 'react-i18next';
import { AppLink } from '@/components/ui';
import type { PlatformCostUsageOrgRowDTO } from '@/api/platform/platformCostUsage.types';
import { UsdTotal } from '@/components/common/UsdTotal';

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
      <section className="rounded-lg border border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900">
        <header className="border-b border-zinc-200 px-4 py-3 dark:border-white/10">
          <h3 className="text-sm font-medium">{t('top.heading')}</h3>
        </header>
        <p className="px-4 py-8 text-center text-sm text-zinc-500">{t('top.empty')}</p>
      </section>
    );
  }
  const topSpend = rows[0]!.spend7dCents;
  return (
    <section className="rounded-lg border border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900">
      <header className="border-b border-zinc-200 px-4 py-3 dark:border-white/10">
        <h3 className="text-sm font-medium">{t('top.heading')}</h3>
      </header>
      <ol className="divide-y divide-zinc-200 dark:divide-white/5">
        {rows.map((r) => {
          const widthPct = barWidthPct(r.spend7dCents, topSpend);
          const inner = (
            <div className="flex flex-col gap-1 px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium truncate">
                  {r.organizationName ?? r.organizationId}
                </span>
                <span className="text-right tabular-nums font-semibold">
                  <UsdTotal cents={r.spend7dCents} unknownEvents={r.unknownCostEventCount7d} />
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-zinc-100 overflow-hidden dark:bg-zinc-800">
                <div
                  className="h-full bg-zinc-900 dark:bg-zinc-100"
                  style={{ width: `${widthPct}%` }}
                />
              </div>
            </div>
          );
          return (
            <li key={r.organizationId} className="hover:bg-zinc-50 dark:hover:bg-zinc-800">
              {r.organizationName ? (
                <AppLink href={`/admin/organizations/${r.organizationId}`} className="block no-underline">
                  {inner}
                </AppLink>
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
