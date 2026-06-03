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

  // Locale-awareness — explicit locale argument proves different separators/symbols
  it('uses French locale grouping and decimal conventions when locale is fr-FR', () => {
    // Empirically derived: "1 234 567,89 $" (narrow-no-break-space thousands,
    // comma decimal, symbol suffix). Value locked from actual Intl.NumberFormat
    // output in Node 25 / V8 jsdom environment — do not guess.
    expect(formatUsdCents('123456789', 'fr-FR')).toBe('1 234 567,89 $');
  });
  it('uses German locale grouping and decimal conventions when locale is de-DE', () => {
    // Empirically derived: "1.234.567,89 $" (period thousands, comma decimal,
    // narrow symbol suffix).
    expect(formatUsdCents('123456789', 'de-DE')).toBe('1.234.567,89 $');
  });

  // Negative amount
  it('formats negative amounts (en locale)', () => {
    // Empirically derived: "-$1.00"
    expect(formatUsdCents('-100', 'en')).toBe('-$1.00');
  });
});
