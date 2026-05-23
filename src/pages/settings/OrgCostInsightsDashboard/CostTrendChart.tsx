import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useUsageBreakdown } from '@/api/cost/useUsageBreakdown';
import { useOrgBudgetConfigForOrg } from '@/api/budget';
import { findAnomalies } from '@/lib/anomalyDetection';
import { BreakdownPills } from './BreakdownPills';
import type { BreakdownByAlias } from '@/api/cost';

interface Props { orgId: string; from: string; to: string; }

interface ChartDatum {
  date: string;
  historicalTotal: number | null;
  projectedTotal: number | null;
}

export function CostTrendChart({ orgId, from, to }: Props) {
  const { t } = useTranslation('settings');
  const [by, setBy] = useState<BreakdownByAlias>('vendor');
  const { data: rollups } = useDailyUsageRollups(orgId, from, to, true);
  const { data: _breakdown, isError: breakdownError } = useUsageBreakdown(orgId, from, to, by, true);
  const { data: budget } = useOrgBudgetConfigForOrg(orgId);

  const { chartData, anomalies, capCentsDisplay } = useMemo(() => {
    const items = rollups?.items ?? [];
    if (items.length === 0) {
      return { chartData: [] as ChartDatum[], anomalies: [] as string[], capCentsDisplay: null as number | null };
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const anomalyDates = findAnomalies(items);

    const historicalItems = items.filter((d) => d.date <= todayIso);
    const totalSoFar = historicalItems.reduce((s, d) => s + Number(d.totalCostCents), 0);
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
      historicalTotal: Number(d.totalCostCents) / 100,
      projectedTotal: null,
    }));
    const projected: ChartDatum[] = projectedDates.map((d) => ({
      date: d,
      historicalTotal: null,
      projectedTotal: dailyRate / 100,
    }));

    // Use monthlyCutoffCents as the cap reference line.
    const capRaw = budget?.monthlyCutoffCents ?? null;
    const cap = capRaw != null ? Number(capRaw) / 100 : null;

    return {
      chartData: [...historical, ...projected],
      anomalies: anomalyDates,
      capCentsDisplay: cap,
    };
  }, [rollups, to, budget]);

  if (chartData.length === 0) {
    return (
      <section className="rounded-lg border bg-card p-4">
        <h3 className="text-sm font-medium">{t('usage.dashboard.chart.title')}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{t('usage.dashboard.chart.empty')}</p>
        <BreakdownPills active={by} onChange={setBy} />
      </section>
    );
  }

  return (
    <section className="rounded-lg border bg-card p-4">
      <h3 className="text-sm font-medium">{t('usage.dashboard.chart.title')}</h3>
      {breakdownError && (
        <p className="text-xs text-amber-600">{t('usage.dashboard.chart.breakdownError')}</p>
      )}
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} unit="$" />
            <Tooltip cursor={{ opacity: 0.1 }} />

            {/* Historical area — solid fill */}
            <Area
              type="monotone"
              dataKey="historicalTotal"
              stroke="#16a34a"
              fill="#16a34a"
              fillOpacity={0.6}
              dot={false}
              name={t('usage.dashboard.chart.title')}
              connectNulls={false}
            />
            {/* Projection cone — faded fill, dashed stroke */}
            <Area
              type="monotone"
              dataKey="projectedTotal"
              stroke="#16a34a"
              strokeDasharray="4 4"
              fill="#16a34a"
              fillOpacity={0.25}
              dot={false}
              name={t('usage.dashboard.chart.projected')}
              connectNulls={false}
            />

            {capCentsDisplay != null && (
              <ReferenceLine
                y={capCentsDisplay}
                stroke="#dc2626"
                strokeDasharray="2 2"
                label={{
                  value: t('usage.dashboard.chart.cap'),
                  position: 'insideTopRight',
                  fontSize: 10,
                }}
              />
            )}
            {anomalies.map((dateIso) => (
              <ReferenceArea
                key={dateIso}
                x1={dateIso}
                x2={dateIso}
                fill="#dc2626"
                fillOpacity={0.2}
                label={{ value: t('usage.dashboard.chart.anomaly'), position: 'top', fontSize: 9 }}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <BreakdownPills active={by} onChange={setBy} />
    </section>
  );
}
