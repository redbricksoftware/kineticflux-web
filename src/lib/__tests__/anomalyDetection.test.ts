import { describe, it, expect } from 'vitest';
import { CREDITS_METRIC, findAnomalies } from '../anomalyDetection';

const day = (d: string, costCents: number) => ({ date: d, totalCostCents: String(costCents), eventCount: '1' });

/** A day charged in credits only — the flow-compute meter writes no cents. */
const computeDay = (d: string, credits: number) => ({
  date: d,
  totalCostCents: '0',
  eventCount: '0',
  totalCreditsMicro: String(credits * 1_000_000),
  llmCreditsMicro: '0',
  flowComputeCreditsMicro: String(credits * 1_000_000),
  flowComputeEventCount: '1',
});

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

  // web-14-F7: NaN / non-numeric totalCostCents must not crash or produce false flags.
  it('skips days whose totalCostCents is NaN (non-numeric string)', () => {
    const baseline = ['04','05','06','07','08','09','10','11'].map((d) => day(`2026-05-${d}`, 100));
    const nanDay = { date: '2026-05-12', totalCostCents: 'not-a-number', eventCount: '1' };
    // The NaN day itself is skipped; no false anomaly reported.
    expect(findAnomalies([...baseline, nanDay])).toEqual([]);
  });

  it('skips NaN days in the rolling window without crashing and does not flag a normal-spend day', () => {
    // One day in the baseline window is NaN. The values filter removes it;
    // the remaining finite days are 100 each (mean=100, stddev=0, threshold=100).
    // The new day at exactly 100 is NOT above the threshold → not flagged.
    const baseline = ['04','05','06','07','08','09','10','11'].map((d) =>
      d === '08'
        ? { date: `2026-05-${d}`, totalCostCents: 'garbage', eventCount: '1' }
        : day(`2026-05-${d}`, 100),
    );
    const normalDay = day('2026-05-12', 100);
    // 100 === threshold (mean + 0*stddev = 100) — not strictly greater, so no flag.
    expect(findAnomalies([...baseline, normalDay])).toEqual([]);
  });

  it('handles a window that is entirely NaN (values filter leaves empty array)', () => {
    const allNan = ['04','05','06','07','08','09','10','11'].map((d) => ({
      date: `2026-05-${d}`,
      totalCostCents: 'NaN',
      eventCount: '1',
    }));
    const spike = day('2026-05-12', 50_000);
    // Window is all-NaN → values.length === 0 → guard continues → no flag
    expect(findAnomalies([...allNan, spike])).toEqual([]);
  });

  // web-14-F7: sustained multi-day spike — prior anomalous days inflate the
  // rolling mean and may suppress later flags (real behavioral subtlety).
  it('a sustained multi-day spike gradually raises the mean and may suppress later flags', () => {
    // Baseline: 7 days at 100 cents.
    const baseline = ['01','02','03','04','05','06','07'].map((d) => day(`2026-05-${d}`, 100));
    // Sustained high spend: all well above the initial baseline mean.
    const sustained = ['08','09','10','11','12','13','14'].map((d) => day(`2026-05-${d}`, 10_000));
    const allDays = [...baseline, ...sustained];
    const flags = findAnomalies(allDays);
    // The first sustained-spike day (08) should be flagged against the quiet baseline window.
    expect(flags).toContain('2026-05-08');
    // By day 14 the rolling window is all spikes; the new spike equals the mean
    // → not anomalous relative to its own elevated window.
    // (behavioral assertion: later days in a fully-elevated window are not flagged)
    expect(flags).not.toContain('2026-05-14');
  });

  it('handles a window containing a mix of finite and non-finite values', () => {
    const mixed = [
      day('2026-05-04', 100),
      { date: '2026-05-05', totalCostCents: '', eventCount: '1' },   // empty string → NaN
      day('2026-05-06', 100),
      { date: '2026-05-07', totalCostCents: 'abc', eventCount: '1' },
      day('2026-05-08', 100),
      day('2026-05-09', 100),
      day('2026-05-10', 100),
      day('2026-05-11', 100),
    ];
    const spike = day('2026-05-12', 10_000);
    const flags = findAnomalies([...mixed, spike]);
    // NaN entries are filtered from the window; the spike is still detected.
    expect(flags).toContain('2026-05-12');
  });
});

describe('findAnomalies with CREDITS_METRIC', () => {
  const baseline = ['04', '05', '06', '07', '08', '09', '10', '11'].map((d) =>
    computeDay(`2026-05-${d}`, 10),
  );
  const spike = computeDay('2026-05-12', 1_000);

  it('flags a flow-compute-only spike', () => {
    expect(findAnomalies([...baseline, spike], CREDITS_METRIC)).toContain('2026-05-12');
  });

  // Negative control: proves the metric argument is what does the work, not
  // some incidental property of the fixture. Under the cents metric every one
  // of these days reads as 0¢, so the spike is invisible — the exact blindness
  // that made a flow-compute-only org render "$0.00 spent".
  it('the default cents metric is blind to the same flow-compute spike', () => {
    expect(findAnomalies([...baseline, spike])).toEqual([]);
  });

  it('suppresses a sub-1-credit spike as near-zero noise', () => {
    const tinyBaseline = ['04', '05', '06', '07', '08', '09', '10', '11'].map((d) => ({
      ...computeDay(`2026-05-${d}`, 0),
      totalCreditsMicro: '1000',
    }));
    const tinySpike = { ...computeDay('2026-05-12', 0), totalCreditsMicro: '500000' };
    expect(findAnomalies([...tinyBaseline, tinySpike], CREDITS_METRIC)).toEqual([]);
  });

  it('treats a missing totalCreditsMicro as zero rather than throwing', () => {
    expect(findAnomalies([...baseline, day('2026-05-12', 10_000)], CREDITS_METRIC)).toEqual([]);
  });
});
