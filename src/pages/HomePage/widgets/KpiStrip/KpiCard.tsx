import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react';
import type { KpiValueDTO } from '@kineticflux/shared-dto/dist/dashboard/dashboardKpis.dto';
import { cn } from '@/lib/utils';

interface Props {
  label: string;
  value: KpiValueDTO | undefined;
  /** Format the numeric value for display. */
  format: (n: number) => string;
  /** When true, "down" deltas are good (errorRate, latency). */
  invertDeltaColor?: boolean;
}

/**
 * Single KPI card. Skeleton when value is undefined; otherwise renders the
 * formatted current value, the label, and a delta indicator.
 *
 * Per spec §5.A widget 1: deltas are color-coded (green up / red down),
 * flipped for `errorRatePct` and `avgLatencyMs` where down is good.
 */
export function KpiCard({ label, value, format, invertDeltaColor = false }: Props) {
  if (!value) {
    return (
      <div className="rounded-lg border border-border bg-card-bg p-4">
        <div className="mb-1 h-3 w-20 animate-pulse rounded bg-muted" />
        <div className="h-7 w-16 animate-pulse rounded bg-muted" />
      </div>
    );
  }

  const dirIcon = value.deltaDirection === 'UP' ? ArrowUp : value.deltaDirection === 'DOWN' ? ArrowDown : ArrowRight;
  const Icon = dirIcon;

  const goodIsDown = invertDeltaColor;
  const isGood = (goodIsDown && value.deltaDirection === 'DOWN') || (!goodIsDown && value.deltaDirection === 'UP');
  const isBad = (goodIsDown && value.deltaDirection === 'UP') || (!goodIsDown && value.deltaDirection === 'DOWN');

  const deltaCls = isGood ? 'text-green-600 dark:text-green-400' : isBad ? 'text-red-600 dark:text-red-400' : 'text-muted-fg';

  return (
    <div className="rounded-lg border border-border bg-card-bg p-4">
      <p className="mb-0.5 text-xs uppercase tracking-wide text-muted-fg">{label}</p>
      <p className="text-2xl font-semibold tabular-nums leading-none text-fg">{format(value.current)}</p>
      <div className={cn('mt-2 flex items-center gap-1 text-xs tabular-nums', deltaCls)}>
        <Icon size={12} />
        <span>
          {value.deltaPct == null ? '—' : `${value.deltaPct >= 0 ? '+' : ''}${value.deltaPct.toFixed(1)}%`}
        </span>
        <span className="text-muted-fg">vs prev</span>
      </div>
    </div>
  );
}
