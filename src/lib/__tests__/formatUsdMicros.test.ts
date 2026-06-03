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

  it('keeps full precision on values beyond Number.MAX_SAFE_INTEGER (BigInt math)', () => {
    // 12_345_678_901_234.56 dollars = 12_345_678_901_234_560_000 micros.
    // Number(m)/10_000 loses the trailing digits; BigInt division does not.
    expect(formatUsdMicros('12345678901234560000')).toBe('$12345678901234.56');
  });

  it('ceils a large sub-cent remainder up without precision drift', () => {
    // 12_345_678_901_234_560_001 micros = $12345678901234.560001 → ceil → .57
    expect(formatUsdMicros('12345678901234560001')).toBe('$12345678901234.57');
  });
});
