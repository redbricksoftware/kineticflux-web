import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useTopFlowsByCost } from '@/api/cost/useTopFlowsByCost';
import { formatUsdCents } from '@/lib/format/money';
import { Subheading, Text, LoadingState, ErrorState, SecondaryButton } from '@/components/ui';

interface Props { orgId: string; from: string; to: string; }

export function TopFlowsCard({ orgId, from, to }: Props) {
  const { t } = useTranslation('settings');
  const topFlows = useTopFlowsByCost(orgId, from, to, 5, true);

  const totals = useMemo(() => {
    const items = topFlows.data?.items ?? [];
    const sum = items.reduce((s, i) => s + Number(i.totalCostCents), 0);
    return { items, sum: sum || 1 };
  }, [topFlows.data]);

  if (topFlows.isPending) {
    return (
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
        <Subheading className="text-sm font-medium">{t('usage.dashboard.topFlows.title')}</Subheading>
        <LoadingState label={t('state.loading')} />
      </section>
    );
  }

  if (topFlows.isError) {
    return (
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
        <Subheading className="text-sm font-medium">{t('usage.dashboard.topFlows.title')}</Subheading>
        <ErrorState title={t('state.networkError')} action={<SecondaryButton type="button" onClick={() => void topFlows.refetch()}>{t('state.retry')}</SecondaryButton>} />
      </section>
    );
  }

  if (totals.items.length === 0) {
    return (
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
        <Subheading className="text-sm font-medium">{t('usage.dashboard.topFlows.title')}</Subheading>
        <Text className="mt-2 text-sm">{t('usage.dashboard.topFlows.empty')}</Text>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
      <Subheading className="text-sm font-medium">{t('usage.dashboard.topFlows.title')}</Subheading>
      <ol className="mt-2 space-y-1 text-sm">
        {totals.items.map((item) => {
          const cents = Number(item.totalCostCents);
          const pct = Math.round((cents / totals.sum) * 100);
          return (
            <li key={item.flowId} className="flex items-center justify-between gap-2">
              <span className="flex-1 truncate">
                {item.flowName ?? t('usage.dashboard.topFlows.deletedFlowFallback')}
              </span>
              <Text className="text-xs">
                {t('usage.dashboard.topFlows.flowStats', {
                  cost: formatUsdCents(String(cents)),
                  pct,
                  runCount: t('usage.dashboard.topFlows.runCount', { count: Number(item.runCount) }),
                })}
              </Text>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
