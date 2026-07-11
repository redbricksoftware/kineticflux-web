/**
 * Pure spend-projection math shared by `CapProjectionHero` (USD cents) and
 * `CreditMeter` (Flux Credits) — same linear "spend-rate so far this period,
 * projected to period end" model, denominated in whatever unit the caller
 * passes (cents or credits). Extracted from `CapProjectionHero` (Flux D
 * Task 24) so the two callers can't drift on the underlying algorithm.
 */

export interface SpendProjectionParams {
  /** Total spent so far this period, in the caller's unit. */
  spent: number;
  /** Whether there is any usage at all this period (distinct from `spent === 0`
   * so callers can special-case "no rows yet" vs. "rows exist but sum to 0"). */
  hasUsage: boolean;
  /** The cap to project against, in the same unit as `spent`; null when unconfigured. */
  cap: number | null;
  periodStart: Date;
  periodEnd: Date;
  /** Defaults to `new Date()` — override in tests. */
  now?: Date;
}

export type SpendProjectionResult =
  | { kind: 'noUsage' }
  | { kind: 'tooEarly'; spent: number }
  | { kind: 'noCap'; spent: number }
  | { kind: 'onTrack'; spent: number; cap: number; pct: number }
  | { kind: 'crosses'; projected: number; cap: number; pct: number; crossDate: Date };

const MS_PER_DAY = 86_400_000;

export function computeSpendProjection(params: SpendProjectionParams): SpendProjectionResult {
  const { spent, hasUsage, cap, periodStart, periodEnd } = params;
  const now = params.now ?? new Date();

  if (!hasUsage) return { kind: 'noUsage' };

  const totalDays = Math.max(1, Math.ceil((periodEnd.getTime() - periodStart.getTime()) / MS_PER_DAY));
  const daysElapsed = Math.max(0, Math.ceil((now.getTime() - periodStart.getTime()) / MS_PER_DAY));
  if (daysElapsed < 3) return { kind: 'tooEarly', spent };

  const dailyRate = spent / daysElapsed;
  const projected = dailyRate * totalDays;

  if (cap == null) return { kind: 'noCap', spent };

  const crosses = projected > cap;
  if (!crosses) {
    return { kind: 'onTrack', spent, cap, pct: Math.round((projected / cap) * 100) };
  }

  // When does cumulative spend reach cap? day = cap / dailyRate from periodStart.
  const crossDay = Math.ceil(cap / dailyRate);
  const crossDate = new Date(periodStart.getTime() + crossDay * MS_PER_DAY);
  return { kind: 'crosses', projected, cap, pct: Math.round((projected / cap) * 100), crossDate };
}

export function formatShortDate(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
