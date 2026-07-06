import { describe, it, expect } from 'vitest';
import {
  costPerCreditMicroCents,
  perTypeMarginBps,
  blendedMarginBps,
  bandFor,
} from './fluxMargin';
import type { RateCard, ModelPrice } from './fluxMargin';

// Same worked example as token-svc's credit-conversion.margin.spec.ts —
// DEEP tier rate vs. an Opus-priced model, at the $0.0099 launch peg.
const DEEP: RateCard = { inPerCredit: 440, outPerCredit: 88, cacheReadPerCredit: 4400, cacheWritePerCredit: 352 };
const OPUS: ModelPrice = {
  inputMicroCentsPerToken: 1500,
  outputMicroCentsPerToken: 7500,
  cacheReadMicroCentsPerToken: 150,
  cacheWriteMicroCentsPerToken: 1875,
};
const CREDIT_VALUE_MICRO_CENTS = 990_000;
const MARGIN_FLOOR_BPS = 12_000;

describe('fluxMargin', () => {
  describe('costPerCreditMicroCents', () => {
    it('computes cost per credit for every column (all four = 660000)', () => {
      expect(costPerCreditMicroCents(DEEP, OPUS)).toEqual({
        input: 660_000,
        output: 660_000,
        cacheRead: 660_000,
        cacheWrite: 660_000,
      });
    });
  });

  describe('perTypeMarginBps', () => {
    it('yields a flat 1.5x (15000 bps) margin on every column', () => {
      expect(perTypeMarginBps(DEEP, OPUS, CREDIT_VALUE_MICRO_CENTS)).toEqual({
        input: 15_000,
        output: 15_000,
        cacheRead: 15_000,
        cacheWrite: 15_000,
      });
    });

    it('treats a zero-or-negative cost column as unbounded margin rather than dividing by zero', () => {
      const freePrice: ModelPrice = { ...OPUS, outputMicroCentsPerToken: 0 };
      expect(perTypeMarginBps(DEEP, freePrice, CREDIT_VALUE_MICRO_CENTS).output).toBe(Number.MAX_SAFE_INTEGER);
    });
  });

  describe('blendedMarginBps', () => {
    it('matches the flat per-type margin under the default reference mix', () => {
      expect(blendedMarginBps(DEEP, OPUS, CREDIT_VALUE_MICRO_CENTS)).toBe(15_000);
    });

    it('still matches under an explicit custom reference mix (same rate:price ratio everywhere)', () => {
      const customMix = { inputTokens: 100, outputTokens: 100, cacheReadTokens: 100, cacheWriteTokens: 100 };
      expect(blendedMarginBps(DEEP, OPUS, CREDIT_VALUE_MICRO_CENTS, customMix)).toBe(15_000);
    });
  });

  describe('bandFor', () => {
    it('bands an in-floor, in-ceiling margin as green', () => {
      const cost = costPerCreditMicroCents(DEEP, OPUS);
      const margin = perTypeMarginBps(DEEP, OPUS, CREDIT_VALUE_MICRO_CENTS);
      expect(bandFor(margin.input, cost.input, CREDIT_VALUE_MICRO_CENTS, MARGIN_FLOOR_BPS)).toBe('green');
    });

    it('bands a fat-fingered >3x margin as amber (too generous a rate, not yet a loss)', () => {
      const fatFingered: RateCard = { ...DEEP, outPerCredit: 8 }; // 10x too generous
      const cost = costPerCreditMicroCents(fatFingered, OPUS);
      const margin = perTypeMarginBps(fatFingered, OPUS, CREDIT_VALUE_MICRO_CENTS);
      expect(cost.output).toBe(60_000); // 8 * 7500
      expect(margin.output).toBe(165_000); // 990000 / 60000 * 10000 = 16.5x
      expect(bandFor(margin.output, cost.output, CREDIT_VALUE_MICRO_CENTS, MARGIN_FLOOR_BPS)).toBe('amber');
    });

    it('bands a column whose cost exceeds the credit value as red (losing money)', () => {
      const pricey: ModelPrice = { ...OPUS, outputMicroCentsPerToken: 15_000 }; // output cost doubles
      const cost = costPerCreditMicroCents(DEEP, pricey);
      const margin = perTypeMarginBps(DEEP, pricey, CREDIT_VALUE_MICRO_CENTS);
      expect(cost.output).toBeGreaterThan(CREDIT_VALUE_MICRO_CENTS); // 88 * 15000 = 1,320,000 > 990,000
      expect(bandFor(margin.output, cost.output, CREDIT_VALUE_MICRO_CENTS, MARGIN_FLOOR_BPS)).toBe('red');
    });

    it('bands a margin exactly at the floor as green (locks the `<` floor boundary, not `<=`)', () => {
      // cost ≤ creditValue, marginBps === marginFloorBps → green (floor is inclusive).
      expect(bandFor(MARGIN_FLOOR_BPS, 660_000, CREDIT_VALUE_MICRO_CENTS, MARGIN_FLOOR_BPS)).toBe('green');
    });

    it('bands a margin exactly at the 3× ceiling as green (locks the `>` ceiling boundary, not `>=`)', () => {
      // cost ≤ creditValue, marginBps === 30000 (exactly 3×) → green (ceiling is inclusive).
      expect(bandFor(30_000, 330_000, CREDIT_VALUE_MICRO_CENTS, MARGIN_FLOOR_BPS)).toBe('green');
    });

    it('bands a below-floor (but not underwater) margin as amber', () => {
      // Tighten the rate so cost rises but stays under the credit value, and the
      // resulting margin (1.1x = 11000 bps) dips under the 12000 bps floor.
      const tight: RateCard = { ...DEEP, outPerCredit: 120 }; // cost = 120*7500 = 900000 < 990000
      const cost = costPerCreditMicroCents(tight, OPUS);
      const margin = perTypeMarginBps(tight, OPUS, CREDIT_VALUE_MICRO_CENTS);
      expect(cost.output).toBe(900_000);
      expect(margin.output).toBe(11_000);
      expect(cost.output).toBeLessThan(CREDIT_VALUE_MICRO_CENTS);
      expect(margin.output).toBeLessThan(MARGIN_FLOOR_BPS);
      expect(bandFor(margin.output, cost.output, CREDIT_VALUE_MICRO_CENTS, MARGIN_FLOOR_BPS)).toBe('amber');
    });
  });
});
