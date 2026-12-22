import { areaY, defineChart, lineY } from '@tanstack/charts';
import { decorative } from '@tanstack/charts/mark/decorative';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { scalePoint } from '@tanstack/charts/scales/point';
import { tooltip } from '@tanstack/charts/tooltip';
import type { ThroughputBucketDTO } from '@kineticflux/shared-dto/dashboard/dashboardThroughput.dto';
import { CHART_GRID, CHART_TICK_FONT_SIZE, monotoneCurve } from '@/lib/chartTheme';

const SUCCESS_COLOR = '#16a34a';
const ERROR_COLOR = '#dc2626';

interface ThroughputInput {
  buckets: ThroughputBucketDTO[];
  labels: { success: string; error: string };
  formatBucket: (iso: string) => string;
}

function fade(id: string, color: string) {
  return {
    id,
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 1,
    stops: [
      { offset: 0.05, color, opacity: 0.6 },
      { offset: 0.95, color, opacity: 0.05 },
    ],
  };
}

export function buildThroughputDefinition({ buckets, labels, formatBucket }: ThroughputInput) {
  const series = [
    { id: 'success', label: labels.success, value: (b: ThroughputBucketDTO) => b.successCount },
    { id: 'error', label: labels.error, value: (b: ThroughputBucketDTO) => b.errorCount },
  ];

  return defineChart({
    marks: series.flatMap(({ id, label, value }) => {
      const rows = buckets.map((b) => ({ bucketStart: b.bucketStart, series: label, count: value(b) }));
      return [
        // Overlaid, not stacked: each area starts at zero.
        decorative(
          areaY(rows, {
            id: `${id}-fill`,
            x: 'bucketStart',
            y1: 0,
            y2: 'count',
            fill: `url(#${id})`,
            fillOpacity: 1,
            curve: monotoneCurve,
          }),
        ),
        lineY(rows, {
          id,
          x: 'bucketStart',
          y: 'count',
          color: 'series',
          key: (d) => `${id}:${d.bucketStart}`,
          strokeWidth: 1,
          curve: monotoneCurve,
        }),
      ];
    }),
    scales: {
      // Keyed on the timestamp, not its label: two days can both have a "14:00".
      x: {
        scale: () => scalePoint<string>().domain(buckets.map((b) => b.bucketStart)),
        axis: { ticks: { format: formatBucket }, tickLabels: { fontSize: CHART_TICK_FONT_SIZE } },
      },
      y: {
        scale: scaleLinear,
        nice: true,
        grid: CHART_GRID,
        axis: { tickLabels: { fontSize: CHART_TICK_FONT_SIZE } },
      },
    },
    color: { domain: [labels.success, labels.error], range: [SUCCESS_COLOR, ERROR_COLOR] },
    gradients: [fade('success', SUCCESS_COLOR), fade('error', ERROR_COLOR)],
    focus: 'group-x',
    maxFocusDistance: Number.POSITIVE_INFINITY,
    tooltip: { use: tooltip, items: [{ channel: 'x', text: (point) => formatBucket(point.xValue) }, 'group', 'y'] },
  });
}
