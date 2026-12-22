import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Chart } from '@tanstack/charts/react';
import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useCreditPolicy } from '@/api/credits/useCreditPolicy';
import { CREDITS_METRIC, findAnomalies } from '@/lib/anomalyDetection';
import { creditsMicroToNumber } from '@/lib/format/credits';
import { Subheading, Text, LoadingState, ErrorState, SecondaryButton } from '@/components/ui';
import { buildCostTrendDefinition } from './costTrendDefinition';

interface Props { orgId: string; from: string; to: string; }

export function CostTrendChart({ orgId, from, to }: Props) {
  const { t } = useTranslation('settings');
  const rollups = useDailyUsageRollups(orgId, from, to, true);
  // The daily velocity cap is the only policy bound denominated in the same
  // window as this series. (Its predecessor drew `monthlyCutoffCents` across a
  // DAILY series, comparing a day's spend to a month's cap.)
  const policy = useCreditPolicy(orgId);

  const definition = useMemo(() => {
    const items = rollups.data?.items ?? [];
    if (items.length === 0) return null;

    const todayIso = new Date().toISOString().slice(0, 10);
    const anomalyDates = findAnomalies(items, CREDITS_METRIC);

    const historicalItems = items.filter((d) => d.date <= todayIso);
    const totalSoFar = historicalItems.reduce((s, d) => s + creditsMicroToNumber(d.totalCreditsMicro), 0);
    const daysElapsed = historicalItems.length || 1;
    const dailyRate = totalSoFar / daysElapsed;

    const periodEnd = new Date(to + (to.includes('T') ? '' : 'T00:00:00Z'));
    const lastItem = items[items.length - 1];
    const lastDate = lastItem?.date ?? todayIso;
    const projectedDates: string[] = [];
    const cursor = new Date(lastDate + 'T00:00:00Z');
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    while (cursor < periodEnd) {
      projectedDates.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    const capRaw = policy.data?.dailyCutoffCredits ?? null;
    const cap = capRaw != null && capRaw !== '' ? Number(capRaw) : null;

    return buildCostTrendDefinition({
      daily: items.map((d) => ({
        date: d.date,
        llmCredits: creditsMicroToNumber(d.llmCreditsMicro),
        flowComputeCredits: creditsMicroToNumber(d.flowComputeCreditsMicro),
      })),
      projectedDates,
      projectedRate: dailyRate,
      anomalyDates,
      dailyCapCredits: cap != null && Number.isFinite(cap) ? cap : null,
      labels: {
        llm: t('usage.dashboard.chart.series.llm'),
        flowCompute: t('usage.dashboard.chart.series.flowCompute'),
        projected: t('usage.dashboard.chart.projected'),
        dailyCap: t('usage.dashboard.chart.dailyCap'),
        anomaly: t('usage.dashboard.chart.anomaly'),
      },
    });
  }, [rollups.data, to, policy.data, t]);

  if (rollups.isPending) {
    return (
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
        <Subheading className="text-sm font-medium">{t('usage.dashboard.chart.title')}</Subheading>
        <LoadingState label={t('state.loading')} />
      </section>
    );
  }

  if (rollups.isError) {
    return (
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
        <Subheading className="text-sm font-medium">{t('usage.dashboard.chart.title')}</Subheading>
        <ErrorState title={t('state.networkError')} action={<SecondaryButton type="button" onClick={() => void rollups.refetch()}>{t('state.retry')}</SecondaryButton>} />
      </section>
    );
  }

  if (!definition) {
    return (
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
        <Subheading className="text-sm font-medium">{t('usage.dashboard.chart.title')}</Subheading>
        <Text className="mt-2 text-sm">{t('usage.dashboard.chart.empty')}</Text>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
      <Subheading className="text-sm font-medium">{t('usage.dashboard.chart.title')}</Subheading>
      <Text className="mt-1 text-xs">{t('usage.dashboard.chart.subtitle')}</Text>
      <Chart definition={definition} height={256} ariaLabel={t('usage.dashboard.chart.title')} />
    </section>
  );
}
