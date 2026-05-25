import { describe, it, expect } from 'vitest';
import { formatUsdMicros } from '../formatUsdMicros';

describe('formatUsdMicros', () => {
  it('formats $1.23 from 1230000 micros', () => {
    expect(formatUsdMicros('1230000')).toBe('$1.23');
  });
  it('rounds tiny amounts up to nearest cent (ceil rule)', () => {
    expect(formatUsdMicros('100')).toBe('$0.01');
  });
  it('ceils $0.4231 → $0.43 from 423100 micros', () => {
    expect(formatUsdMicros('423100')).toBe('$0.43');
  });
  it('accepts bigint input', () => {
    expect(formatUsdMicros(1230000n)).toBe('$1.23');
  });
  it('returns "—" for 0 or null/undefined', () => {
    expect(formatUsdMicros('0')).toBe('—');
    expect(formatUsdMicros(0n)).toBe('—');
    expect(formatUsdMicros(null)).toBe('—');
    expect(formatUsdMicros(undefined)).toBe('—');
  });
});
