import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useCreditPolicy } from '@/api/credits/useCreditPolicy';
import { CREDITS_METRIC, findAnomalies } from '@/lib/anomalyDetection';
import { creditsMicroToNumber } from '@/lib/format/credits';
import { Subheading, Text, LoadingState, ErrorState, SecondaryButton } from '@/components/ui';

interface Props { orgId: string; from: string; to: string; }

interface ChartDatum {
  date: string;
  /** Stacked historical segments — the two credit meters. */
  llmCredits: number | null;
  flowComputeCredits: number | null;
  /** Unstacked projection of the COMBINED daily rate. */
  projectedTotal: number | null;
}

export function CostTrendChart({ orgId, from, to }: Props) {
  const { t } = useTranslation('settings');
  const rollups = useDailyUsageRollups(orgId, from, to, true);
  // The daily velocity cap is the only policy bound denominated in the same
  // window as this series. (Its predecessor drew `monthlyCutoffCents` across a
  // DAILY series, comparing a day's spend to a month's cap.)
  const policy = useCreditPolicy(orgId);

  const { chartData, anomalies, dailyCapCredits } = useMemo(() => {
    const items = rollups.data?.items ?? [];
    if (items.length === 0) {
      return { chartData: [] as ChartDatum[], anomalies: [] as string[], dailyCapCredits: null as number | null };
    }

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

    const historical: ChartDatum[] = items.map((d) => ({
      date: d.date,
      llmCredits: creditsMicroToNumber(d.llmCreditsMicro),
      flowComputeCredits: creditsMicroToNumber(d.flowComputeCreditsMicro),
      projectedTotal: null,
    }));
    const projected: ChartDatum[] = projectedDates.map((d) => ({
      date: d,
      llmCredits: null,
      flowComputeCredits: null,
      projectedTotal: dailyRate,
    }));

    const capRaw = policy.data?.dailyCutoffCredits ?? null;
    const cap = capRaw != null && capRaw !== '' ? Number(capRaw) : null;

    return {
      chartData: [...historical, ...projected],
      anomalies: anomalyDates,
      dailyCapCredits: cap != null && Number.isFinite(cap) ? cap : null,
    };
  }, [rollups, to, policy.data]);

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

  if (chartData.length === 0) {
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
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip cursor={{ opacity: 0.1 }} />
            {/* Two series carry identity, so a legend is mandatory — colour is
                never the only channel telling LLM from flow compute. */}
            <Legend wrapperStyle={{ fontSize: 11 }} />

            {/* Historical, stacked: the two segments sum to the day's credits.
                The 1px surface-coloured stroke is the 2px gap between stacked
                fills, so adjacent segments never bleed into one another. */}
            <Area
              type="monotone"
              stackId="spend"
              dataKey="llmCredits"
              stroke="var(--color-series-1)"
              fill="var(--color-series-1)"
              fillOpacity={0.7}
              dot={false}
              name={t('usage.dashboard.chart.series.llm')}
              connectNulls={false}
            />
            <Area
              type="monotone"
              stackId="spend"
              dataKey="flowComputeCredits"
              stroke="var(--color-series-2)"
              fill="var(--color-series-2)"
              fillOpacity={0.7}
              dot={false}
              name={t('usage.dashboard.chart.series.flowCompute')}
              connectNulls={false}
            />
            {/* Projection cone — the COMBINED daily rate, deliberately outside
                the stack so it reads as one estimate rather than a third meter. */}
            <Area
              type="monotone"
              dataKey="projectedTotal"
              stroke="var(--color-series-1)"
              strokeDasharray="4 4"
              fill="var(--color-series-1)"
              fillOpacity={0.2}
              dot={false}
              name={t('usage.dashboard.chart.projected')}
              connectNulls={false}
            />

            {dailyCapCredits != null && (
              <ReferenceLine
                y={dailyCapCredits}
                stroke="#dc2626"
                strokeDasharray="2 2"
                label={{
                  value: t('usage.dashboard.chart.dailyCap'),
                  position: 'insideTopRight',
                  fontSize: 10,
                }}
              />
            )}
            {anomalies.map((dateIso) => {
              const point = chartData.find((d) => d.date === dateIso);
              if (!point) return null;
              return (
                <ReferenceDot
                  key={dateIso}
                  x={dateIso}
                  y={(point.llmCredits ?? 0) + (point.flowComputeCredits ?? 0)}
                  r={5}
                  fill="rgba(239, 68, 68, 0.8)"
                  stroke="white"
                  strokeWidth={1.5}
                  label={{ value: t('usage.dashboard.chart.anomaly'), position: 'top', fontSize: 9 }}
                />
              );
            })}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
