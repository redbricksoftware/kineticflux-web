import { describe, it, expect } from 'vitest';
import { handleColor } from './handleColors';

describe('handleColor', () => {
  it('returns the same color for the same string', () => {
    expect(handleColor('ADPConnection')).toBe(handleColor('ADPConnection'));
  });

  it('different strings produce different colors (probabilistic)', () => {
    expect(handleColor('A')).not.toBe(handleColor('B'));
  });

  it('order-independent for arrays', () => {
    expect(handleColor(['A', 'B'])).toBe(handleColor(['B', 'A']));
  });

  it('returns a hsl(...) string', () => {
    expect(handleColor('X')).toMatch(/^hsl\(\d+,\s*\d+%,\s*\d+%\)$/);
  });
});
