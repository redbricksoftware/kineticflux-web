import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { isBillingNotConfiguredError } from '@/lib/httpError';
import { useTopFlowsByCost } from '@/api/cost/useTopFlowsByCost';
import { formatCreditsMicro, sumCreditsMicro } from '@/lib/format/credits';
import { Subheading, Text, LoadingState, ErrorState, SecondaryButton } from '@/components/ui';

interface Props { orgId: string; from: string; to: string; }

/** Share of the listed total, as a whole percent. Ratio only — an inherently
 * approximate figure, so the bigint totals are narrowed here and nowhere else. */
function sharePercent(itemMicro: string, totalMicro: string): number {
  const total = Number(totalMicro);
  if (!Number.isFinite(total) || total <= 0) return 0;
  return Math.round((Number(itemMicro) / total) * 100);
}

export function TopFlowsCard({ orgId, from, to }: Props) {
  const { t } = useTranslation('settings');
  const topFlows = useTopFlowsByCost(orgId, from, to, 5, true);

  const totals = useMemo(() => {
    const items = topFlows.data?.items ?? [];
    // Exact bigint sum. `Number(i.totalCostCents)` was the old reducer; credits
    // are micro-denominated bigint strings, so a Number() sum drifts on large
    // totals (web f99e0970's float-narrowing class).
    return { items, sumMicro: sumCreditsMicro(items.map((i) => i.totalCreditsMicro)) };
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
    if (isBillingNotConfiguredError(topFlows.error)) {
      return (
        <section className="min-w-0 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
          <Subheading className="text-sm font-medium">{t('usage.dashboard.topFlows.title')}</Subheading>
          <Text className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            {t('usage.dashboard.topFlows.unavailable')}
          </Text>
        </section>
      );
    }
    return (
      <section className="min-w-0 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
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
        {totals.items.map((item) => (
          <li key={item.flowId} className="flex items-center justify-between gap-2">
            <span className="flex-1 truncate">
              {item.flowName ?? t('usage.dashboard.topFlows.deletedFlowFallback')}
            </span>
            <Text className="text-xs">
              {t('usage.dashboard.topFlows.flowStats', {
                cost: t('usage.dashboard.creditsValue', {
                  credits: formatCreditsMicro(item.totalCreditsMicro),
                }),
                pct: sharePercent(item.totalCreditsMicro ?? '0', totals.sumMicro),
                runCount: t('usage.dashboard.topFlows.runCount', { count: Number(item.runCount) }),
              })}
            </Text>
          </li>
        ))}
      </ol>
    </section>
  );
}
