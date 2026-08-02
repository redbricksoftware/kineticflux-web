import {
  creditsMicroToNumber,
  creditsToMicro,
  formatCredits,
  formatCreditsMicro,
  sumCreditsMicro,
} from './credits';

describe('formatCreditsMicro', () => {
  it('formats whole credits', () => {
    expect(formatCreditsMicro('2500000', 'en-US')).toBe('2.5');
  });
  it('formats zero', () => {
    expect(formatCreditsMicro('0', 'en-US')).toBe('0');
  });
  it('rounds the DISPLAY to two fraction digits', () => {
    expect(formatCreditsMicro('1234567', 'en-US')).toBe('1.23');
  });
  it('groups thousands', () => {
    expect(formatCreditsMicro('1234567000000', 'en-US')).toBe('1,234,567');
  });
  it('formats negatives', () => {
    expect(formatCreditsMicro('-2500000', 'en-US')).toBe('-2.5');
  });

  // The whole reason this formatter exists rather than `Number(micro) / 1e6`:
  // micro-credits cross 2^53 at ~9e9 credits, well inside an enterprise annual
  // total, and a float round-trip silently reports the wrong number there.
  it('stays exact beyond Number.MAX_SAFE_INTEGER micro-credits', () => {
    // 9,007,199,254.740993 credits — one micro-credit past 2^53, which
    // Number() rounds down to …0.740992.
    expect(formatCreditsMicro('9007199254740993', 'en-US', 6)).toBe('9,007,199,254.740993');
  });

  it('yields 0 for an absent or non-numeric value rather than throwing', () => {
    expect(formatCreditsMicro(undefined, 'en-US')).toBe('0');
    expect(formatCreditsMicro(null, 'en-US')).toBe('0');
    expect(formatCreditsMicro('not-a-number', 'en-US')).toBe('0');
  });

  it('uses locale grouping and decimal conventions', () => {
    // Narrow-no-break-space (U+202F) thousands + comma decimal in fr-FR.
    expect(formatCreditsMicro('1234567500000', 'fr-FR')).toBe('1 234 567,5');
  });
});

describe('sumCreditsMicro', () => {
  it('sums exactly past 2^53', () => {
    expect(sumCreditsMicro(['9007199254740992', '1', '1'])).toBe('9007199254740994');
  });
  it('treats absent and malformed entries as zero', () => {
    expect(sumCreditsMicro(['5', undefined, null, '', 'nope', '5'])).toBe('10');
  });
  it('sums an empty iterable to zero', () => {
    expect(sumCreditsMicro([])).toBe('0');
  });
});

describe('formatCredits', () => {
  it('formats a whole-credit bigint string with grouping', () => {
    expect(formatCredits('2000000', 'en-US')).toBe('2,000,000');
  });
  it('yields 0 for absent values', () => {
    expect(formatCredits(null, 'en-US')).toBe('0');
  });
});

describe('creditsMicroToNumber', () => {
  it('narrows to a plain credit count for plotting', () => {
    expect(creditsMicroToNumber('2500000')).toBe(2.5);
  });
  it('yields 0 for absent values', () => {
    expect(creditsMicroToNumber(undefined)).toBe(0);
  });
});

describe('creditsToMicro', () => {
  it('scales whole credits up to micro-credits exactly', () => {
    expect(creditsToMicro('9007199254740993')).toBe('9007199254740993000000');
  });
  it('yields 0 for absent values', () => {
    expect(creditsToMicro(null)).toBe('0');
  });
});
