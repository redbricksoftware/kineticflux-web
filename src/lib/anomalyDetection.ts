import type { DailyUsageRollupDTO } from '@kineticflux/shared-dto/cost/usageRollup.dto';

const ROLLING_WINDOW = 7;
const SIGMA_MULTIPLIER = 2;
const ABSOLUTE_MIN_CENTS = 100;                                                                       // $1 floor
const PERIOD_LEAD_IN_DAYS = 3;                                                                        // suppress flags in the first N days

/** How a day's magnitude is read, and the near-zero floor in that same unit.
 * Both move together — a floor is meaningless without the unit it is denominated
 * in, so callers cannot swap one without the other. */
export interface AnomalyMetric {
  valueOf: (day: DailyUsageRollupDTO) => number;
  /** Days below this are never flagged, in `valueOf`'s unit. */
  absoluteMin: number;
}

/** LLM cents — the original metric, kept as the default so existing callers
 * are unchanged. Blind to `flow_compute_events`, which carries no cents. */
export const CENTS_METRIC: AnomalyMetric = {
  valueOf: (d) => Number(d.totalCostCents),
  absoluteMin: ABSOLUTE_MIN_CENTS,
};

/** Total micro-credits across BOTH meters, with a 1-credit floor. A
 * flow-compute-only org has zero cents on every day, so under CENTS_METRIC it
 * can never produce an anomaly — the same blindness that made it read as
 * "$0.00 spent". */
export const CREDITS_METRIC: AnomalyMetric = {
  valueOf: (d) => Number(d.totalCreditsMicro ?? '0'),
  absoluteMin: 1_000_000,
};

/**
 * Pure function: return dates (YYYY-MM-DD) flagged as anomalies.
 *
 * A day is flagged when:
 *   1. it is at least `PERIOD_LEAD_IN_DAYS` days into the input series,
 *   2. its spend exceeds `metric.absoluteMin` in absolute terms (suppress near-zero noise), AND
 *   3. its spend is more than `mean + SIGMA_MULTIPLIER * stddev` of the prior rolling window of up to `ROLLING_WINDOW` days.
 */
export function findAnomalies(
  rollups: ReadonlyArray<DailyUsageRollupDTO>,
  metric: AnomalyMetric = CENTS_METRIC,
): string[] {
  const flagged: string[] = [];

  for (let i = 0; i < rollups.length; i++) {
    if (i < PERIOD_LEAD_IN_DAYS) continue;

    const day = rollups[i];
    if (day == null) continue;
    const dayValue = metric.valueOf(day);
    if (!Number.isFinite(dayValue) || dayValue < metric.absoluteMin) continue;

    const windowStart = Math.max(0, i - ROLLING_WINDOW);
    const window = rollups.slice(windowStart, i);
    if (window.length === 0) continue;

    const values = window.map(metric.valueOf).filter((v) => Number.isFinite(v));
    if (values.length === 0) continue;

    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
    const stddev = Math.sqrt(variance);
    const threshold = mean + SIGMA_MULTIPLIER * stddev;

    if (dayValue > threshold) flagged.push(day.date);
  }

  return flagged;
}
