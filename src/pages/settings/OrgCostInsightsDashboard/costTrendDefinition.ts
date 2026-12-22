import { areaY, colorLegend, defineChart, dot, lineY, ruleY, stack, text } from '@tanstack/charts';
import { decorative } from '@tanstack/charts/mark/decorative';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { scalePoint } from '@tanstack/charts/scales/point';
import { tooltip } from '@tanstack/charts/tooltip';
import { CHART_GRID, CHART_TICK_FONT_SIZE, monotoneCurve } from '@/lib/chartTheme';

export interface DailyCredits {
  date: string;
  llmCredits: number;
  flowComputeCredits: number;
}

export interface CostTrendInput {
  daily: DailyCredits[];
  /** Days after the last rollup, each drawn at `projectedRate`. */
  projectedDates: string[];
  /** Projection of the COMBINED daily rate. */
  projectedRate: number;
  anomalyDates: string[];
  dailyCapCredits: number | null;
  labels: {
    llm: string;
    flowCompute: string;
    projected: string;
    dailyCap: string;
    anomaly: string;
  };
}

const LLM_COLOR = 'var(--color-series-1)';
const COMPUTE_COLOR = 'var(--color-series-2)';
const Y_NICE_TICKS = 5;

/** Top of the y axis for the plotted usage, before any cap line. */
function axisTop(input: CostTrendInput): number {
  const max = Math.max(
    input.projectedDates.length > 0 ? input.projectedRate : 0,
    ...input.daily.map((d) => d.llmCredits + d.flowComputeCredits),
  );
  return scaleLinear().domain([0, max]).nice(Y_NICE_TICKS).domain()[1] ?? max;
}

export function buildCostTrendDefinition(input: CostTrendInput) {
  const { daily, projectedDates, projectedRate, anomalyDates, dailyCapCredits, labels } = input;

  const segments = [
    ...daily.map((d) => ({ date: d.date, series: labels.llm, credits: d.llmCredits })),
    ...daily.map((d) => ({ date: d.date, series: labels.flowCompute, credits: d.flowComputeCredits })),
  ];
  const projection = projectedDates.map((date) => ({ date, series: labels.projected, credits: projectedRate }));
  const dates = [...daily.map((d) => d.date), ...projectedDates];

  const anomalies = daily
    .filter((d) => anomalyDates.includes(d.date))
    .map((d) => ({ date: d.date, credits: d.llmCredits + d.flowComputeCredits }));

  // A cap far above current usage would flatten the series to the baseline, so
  // the line appears only once it falls inside the axis the usage itself needs.
  const cap = dailyCapCredits != null && dailyCapCredits <= axisTop(input) ? [{ credits: dailyCapCredits }] : [];

  return defineChart({
    marks: [
      // Historical, stacked: the two segments sum to the day's credits.
      areaY(segments, {
        id: 'spend',
        x: 'date',
        y: 'credits',
        color: 'series',
        key: (d) => `${d.series}:${d.date}`,
        layout: stack({ order: [labels.llm, labels.flowCompute] }),
        fillOpacity: 0.7,
        curve: monotoneCurve,
      }),
      // Projection — the COMBINED daily rate, deliberately outside the stack so
      // it reads as one estimate rather than a third meter.
      decorative(
        areaY(projection, {
          id: 'projection-fill',
          x: 'date',
          y1: 0,
          y2: 'credits',
          color: 'series',
          fillOpacity: 0.2,
        }),
      ),
      lineY(projection, {
        id: 'projection',
        x: 'date',
        y: 'credits',
        color: 'series',
        key: (d) => `${d.series}:${d.date}`,
        strokeDasharray: '4 4',
        strokeWidth: 1,
      }),
      ruleY(cap, { id: 'daily-cap', y: 'credits', stroke: '#dc2626', strokeOpacity: 1, strokeDasharray: '2 2' }),
      decorative(
        text(cap, {
          id: 'daily-cap-label',
          x: () => dates[dates.length - 1],
          y: 'credits',
          text: () => labels.dailyCap,
          anchor: 'end',
          dy: 9,
          fontSize: 10,
        }),
      ),
      decorative(
        dot(anomalies, {
          id: 'anomalies',
          x: 'date',
          y: 'credits',
          r: 5,
          fill: 'rgba(239, 68, 68, 0.8)',
          stroke: 'white',
          strokeWidth: 1.5,
        }),
      ),
      decorative(
        text(anomalies, {
          id: 'anomaly-labels',
          x: 'date',
          y: 'credits',
          text: () => labels.anomaly,
          dy: -12,
          fontSize: 9,
        }),
      ),
    ],
    scales: {
      x: {
        scale: () => scalePoint<string>().domain(dates),
        axis: { tickLabels: { fontSize: CHART_TICK_FONT_SIZE } },
      },
      y: {
        scale: scaleLinear,
        nice: Y_NICE_TICKS,
        grid: CHART_GRID,
        axis: { tickLabels: { fontSize: CHART_TICK_FONT_SIZE } },
      },
    },
    color: {
      domain: projection.length > 0 ? [labels.llm, labels.flowCompute, labels.projected] : [labels.llm, labels.flowCompute],
      range: [LLM_COLOR, COMPUTE_COLOR, LLM_COLOR],
      // Two series carry identity, so a legend is mandatory — colour is never
      // the only channel telling LLM from flow compute.
      legend: colorLegend(),
    },
    focus: 'group-x',
    maxFocusDistance: Number.POSITIVE_INFINITY,
    tooltip,
  });
}
