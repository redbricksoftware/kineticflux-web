import { describe, it, expect } from 'vitest';
import { findAnomalies } from '../anomalyDetection';

const day = (d: string, costCents: number) => ({ date: d, totalCostCents: String(costCents), eventCount: '1' });

describe('findAnomalies', () => {
  it('returns empty for empty input', () => {
    expect(findAnomalies([])).toEqual([]);
  });

  it('returns empty for all-zero input', () => {
    const rollups = ['01','02','03','04','05','06','07','08','09','10'].map((d) => day(`2026-05-${d}`, 0));
    expect(findAnomalies(rollups)).toEqual([]);
  });

  it('suppresses anomalies in the first 3 days of the period (insufficient window)', () => {
    const rollups = [day('2026-05-01', 100_000), day('2026-05-02', 100_000), day('2026-05-03', 100_000)];
    expect(findAnomalies(rollups)).toEqual([]);
  });

  it('flags a single-day spike above 2σ over rolling 7-day mean', () => {
    const baseline = ['04','05','06','07','08','09','10','11'].map((d) => day(`2026-05-${d}`, 100));
    const spike = day('2026-05-12', 10_000);                                                          // ~100× the mean
    const dates = findAnomalies([...baseline, spike]);
    expect(dates).toContain('2026-05-12');
  });

  it('does not flag days with uniform spend across the window', () => {
    // All days have identical spend. stddev = 0, threshold = mean, new days equal mean → not flagged.
    const dates2 = ['04','05','06','07','08','09','10','11','12','13','14','15','16','17'];
    const rollups = dates2.map((d) => day(`2026-05-${d}`, 200));
    const dates = findAnomalies(rollups);
    expect(dates).toEqual([]);
  });

  it('suppresses near-zero days below $1 absolute threshold even if statistically anomalous', () => {
    const baseline = ['04','05','06','07','08','09','10','11'].map((d) => day(`2026-05-${d}`, 1));
    const tinySpike = day('2026-05-12', 50);                                                          // 50¢ — under $1 threshold
    expect(findAnomalies([...baseline, tinySpike])).toEqual([]);
  });
});
