import { formatDurationMs } from './duration';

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
