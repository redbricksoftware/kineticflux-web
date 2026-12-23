import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Chart } from '@tanstack/charts/react';
import type { DailyUsageRollupDTO } from '@kineticflux/shared-dto/cost/usageRollup.dto';
import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useCreditPolicy } from '@/api/credits/useCreditPolicy';
import { CREDITS_METRIC, findAnomalies } from '@/lib/anomalyDetection';
import { creditsMicroToNumber } from '@/lib/format/credits';
import { Subheading, Text, LoadingState, ErrorState, SecondaryButton } from '@/components/ui';
import { buildCostTrendDefinition } from './costTrendDefinition';

interface Props { orgId: string; from: string; to: string; }

/** The UTC days from `from` up to, but not including, `to`. */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  const end = Date.parse(to);
  const cursor = new Date(from.slice(0, 10));
  while (cursor.getTime() < end) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

const emptyDay = (date: string): DailyUsageRollupDTO => ({
  date,
  totalCostCents: '0',
  eventCount: '0',
  llmCreditsMicro: '0',
  flowComputeCreditsMicro: '0',
  totalCreditsMicro: '0',
});

export function CostTrendChart({ orgId, from, to }: Props) {
  const { t } = useTranslation('settings');
  const rollups = useDailyUsageRollups(orgId, from, to, true);
  // The daily velocity cap is the only policy bound denominated in the same
  // window as this series. (Its predecessor drew `monthlyCutoffCents` across a
  // DAILY series, comparing a day's spend to a month's cap.)
  const policy = useCreditPolicy(orgId);

  const definition = useMemo(() => {
    const used = rollups.data?.items ?? [];
    if (used.length === 0) return null;

    // There is no rollup for a day without usage. Those days count all the same:
    // in the rate, for what is unusual, and on the axis.
    const byDate = new Map(used.map((d) => [d.date, d]));
    const periodDays = daysBetween(from, to);
    const todayIso = new Date().toISOString().slice(0, 10);
    const lastUsed = used[used.length - 1]!.date;
    const elapsed = periodDays.filter((date) => date <= todayIso || date <= lastUsed);
    const items = elapsed.map((date) => byDate.get(date) ?? emptyDay(date));

    const anomalyDates = findAnomalies(items, CREDITS_METRIC);
    const totalSoFar = items.reduce((s, d) => s + creditsMicroToNumber(d.totalCreditsMicro), 0);
    const dailyRate = totalSoFar / (items.length || 1);
    const projectedDates = periodDays.slice(items.length);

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
  }, [rollups.data, from, to, policy.data, t]);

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
