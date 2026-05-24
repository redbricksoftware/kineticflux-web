import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useTopFlowsByCost } from '@/api/cost/useTopFlowsByCost';

interface Props { orgId: string; from: string; to: string; }

function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function TopFlowsCard({ orgId, from, to }: Props) {
  const { t } = useTranslation('settings');
  const { data, isError } = useTopFlowsByCost(orgId, from, to, 5, true);

  const totals = useMemo(() => {
    const items = data?.items ?? [];
    const sum = items.reduce((s, i) => s + Number(i.totalCostCents), 0);
    return { items, sum: sum || 1 };
  }, [data]);

  if (isError) {
    return (
      <section className="rounded-lg border bg-card p-4">
        <h3 className="text-sm font-medium">{t('usage.dashboard.topFlows.title')}</h3>
        <p className="mt-2 text-xs text-amber-600">{t('usage.dashboard.topFlows.error')}</p>
      </section>
    );
  }

  if (totals.items.length === 0) {
    return (
      <section className="rounded-lg border bg-card p-4">
        <h3 className="text-sm font-medium">{t('usage.dashboard.topFlows.title')}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{t('usage.dashboard.topFlows.empty')}</p>
      </section>
    );
  }

  return (
    <section className="rounded-lg border bg-card p-4">
      <h3 className="text-sm font-medium">{t('usage.dashboard.topFlows.title')}</h3>
      <ol className="mt-2 space-y-1 text-sm">
        {totals.items.map((item) => {
          const cents = Number(item.totalCostCents);
          const pct = Math.round((cents / totals.sum) * 100);
          return (
            <li key={item.flowId} className="flex items-center justify-between gap-2">
              <span className="flex-1 truncate">
                {item.flowName ?? t('usage.dashboard.topFlows.deletedFlowFallback')}
              </span>
              <span className="text-xs text-muted-foreground">
                {t('usage.dashboard.topFlows.flowStats', {
                  cost: formatUsd(cents),
                  pct,
                  runCount: t('usage.dashboard.topFlows.runCount', { count: Number(item.runCount) }),
                })}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
