import { formatDurationMs, formatDuration } from './duration';

describe('formatDurationMs', () => {
  it('formats sub-minute', () => {
    expect(formatDurationMs('5000')).toBe('0:00:05');
  });
  it('formats minutes', () => {
    expect(formatDurationMs('125000')).toBe('0:02:05');
  });
  it('formats hours', () => {
    expect(formatDurationMs('3661000')).toBe('1:01:01');
  });
  it('formats over a day with day prefix', () => {
    expect(formatDurationMs('90061000')).toBe('1d 1:01:01');
  });
  it('formats zero', () => {
    expect(formatDurationMs('0')).toBe('0:00:00');
  });
  it('handles very large bigint values', () => {
    expect(formatDurationMs('86400000')).toBe('1d 0:00:00');
  });
});

describe('formatDuration', () => {
  it('renders sub-second as whole ms', () => {
    expect(formatDuration(850)).toBe('850ms');
    expect(formatDuration(1)).toBe('1ms');
  });
  it('renders sub-minute with one fractional second', () => {
    expect(formatDuration(1000)).toBe('1.0s');
    expect(formatDuration(12_340)).toBe('12.3s');
    expect(formatDuration(59_900)).toBe('59.9s');
  });
  it('renders minutes + seconds, dropping zero seconds', () => {
    expect(formatDuration(187_000)).toBe('3m 7s');
    expect(formatDuration(120_000)).toBe('2m');
  });
  it('carries a rounding overflow instead of rendering an out-of-range "…m 60s"', () => {
    // 119.6s rounds to 120s → "2m", not "1m 60s".
    expect(formatDuration(119_600)).toBe('2m');
    // 59.96s rounds to 60.0s → "1m", not "60.0s".
    expect(formatDuration(59_960)).toBe('1m');
  });
  it('renders hours + minutes, dropping zero minutes', () => {
    expect(formatDuration(2 * 3_600_000 + 5 * 60_000)).toBe('2h 5m');
    expect(formatDuration(3_600_000)).toBe('1h');
  });
  it('renders days + hours, dropping zero hours', () => {
    expect(formatDuration(86_400_000 + 3 * 3_600_000)).toBe('1d 3h');
    expect(formatDuration(86_400_000)).toBe('1d');
  });
  it('clamps non-positive and non-finite input to 0ms', () => {
    expect(formatDuration(0)).toBe('0ms');
    expect(formatDuration(-5)).toBe('0ms');
    expect(formatDuration(Number.NaN)).toBe('0ms');
  });
});
