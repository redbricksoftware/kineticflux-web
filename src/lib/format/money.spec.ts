import { formatUsdCents } from './money';

describe('formatUsdCents', () => {
  it('formats whole-dollar amounts', () => {
    expect(formatUsdCents('100')).toBe('$1.00');
  });
  it('formats sub-dollar amounts', () => {
    expect(formatUsdCents('42')).toBe('$0.42');
  });
  it('formats large amounts with thousands separators', () => {
    expect(formatUsdCents('123456789')).toBe('$1,234,567.89');
  });
  it('formats zero', () => {
    expect(formatUsdCents('0')).toBe('$0.00');
  });
  it('handles very large bigint values (beyond Number.MAX_SAFE_INTEGER cents)', () => {
    const out = formatUsdCents('100000000000000000');
    expect(out).toMatch(/^\$1,000,000,000,000,000\.00$/);
  });
});
