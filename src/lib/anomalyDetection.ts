import type { DailyUsageRollupDTO } from '@kineticflux/shared-dto/dist/cost/usageRollup.dto';

const ROLLING_WINDOW = 7;
const SIGMA_MULTIPLIER = 2;
const ABSOLUTE_MIN_CENTS = 100;                                                                       // $1 floor
const PERIOD_LEAD_IN_DAYS = 3;                                                                        // suppress flags in the first N days

/**
 * Pure function: return dates (YYYY-MM-DD) flagged as anomalies.
 *
 * A day is flagged when:
 *   1. it is at least `PERIOD_LEAD_IN_DAYS` days into the input series,
 *   2. its spend exceeds `ABSOLUTE_MIN_CENTS` in absolute terms (suppress near-zero noise), AND
 *   3. its spend is more than `mean + SIGMA_MULTIPLIER * stddev` of the prior rolling window of up to `ROLLING_WINDOW` days.
 */
export function findAnomalies(rollups: ReadonlyArray<DailyUsageRollupDTO>): string[] {
  const flagged: string[] = [];

  for (let i = 0; i < rollups.length; i++) {
    if (i < PERIOD_LEAD_IN_DAYS) continue;

    const day = rollups[i];
    if (day == null) continue;
    const dayCents = Number(day.totalCostCents);
    if (!Number.isFinite(dayCents) || dayCents < ABSOLUTE_MIN_CENTS) continue;

    const windowStart = Math.max(0, i - ROLLING_WINDOW);
    const window = rollups.slice(windowStart, i);
    if (window.length === 0) continue;

    const values = window.map((d) => Number(d.totalCostCents)).filter((v) => Number.isFinite(v));
    if (values.length === 0) continue;

    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
    const stddev = Math.sqrt(variance);
    const threshold = mean + SIGMA_MULTIPLIER * stddev;

    if (dayCents > threshold) flagged.push(day.date);
  }

  return flagged;
}
