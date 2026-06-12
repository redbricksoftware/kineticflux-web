/**
 * Unit tests for the e2e seed fail-closed guard (web-01-F2).
 *
 * The guard requires ALL THREE conditions simultaneously:
 *   (a) DB name ends with "_test"
 *   (b) NODE_ENV is not "production" or "staging"
 *   (c) KF_ALLOW_SEED=1 is explicitly set
 *
 * If any condition is absent the guard MUST throw.
 */
import { describe, it, expect } from 'vitest';
import { assertSeedAllowed } from '../e2eSeedGuard';

/** Happy-path env that satisfies all three conditions. */
const VALID_ENV = {
  dbName: 'kineticflux_test',
  nodeEnv: 'test',
  allowSeed: true,
} as const;

describe('assertSeedAllowed — fail-closed guard (web-01-F2)', () => {
  // ── Happy path ──────────────────────────────────────────────────────────────
  it('does NOT throw when all three conditions are met', () => {
    expect(() => assertSeedAllowed(VALID_ENV)).not.toThrow();
  });

  it('also passes for any *_test suffixed db name', () => {
    expect(() =>
      assertSeedAllowed({ ...VALID_ENV, dbName: 'myapp_test' }),
    ).not.toThrow();
  });

  // ── Condition (a): DB name must end with "_test" ──────────────────────────
  it('throws when DB name is the generic "kineticflux" (no _test suffix)', () => {
    expect(() =>
      assertSeedAllowed({ ...VALID_ENV, dbName: 'kineticflux' }),
    ).toThrow(/does not end with "_test"/);
  });

  it('throws when DB name is "production_db"', () => {
    expect(() =>
      assertSeedAllowed({ ...VALID_ENV, dbName: 'production_db' }),
    ).toThrow(/does not end with "_test"/);
  });

  it('throws when DB name is empty string', () => {
    expect(() =>
      assertSeedAllowed({ ...VALID_ENV, dbName: '' }),
    ).toThrow(/does not end with "_test"/);
  });

  // ── Condition (b): NODE_ENV must not be production/staging ────────────────
  it('throws when NODE_ENV is "production"', () => {
    expect(() =>
      assertSeedAllowed({ ...VALID_ENV, nodeEnv: 'production' }),
    ).toThrow(/production-class environment/);
  });

  it('throws when NODE_ENV is "staging"', () => {
    expect(() =>
      assertSeedAllowed({ ...VALID_ENV, nodeEnv: 'staging' }),
    ).toThrow(/production-class environment/);
  });

  it('does NOT throw when NODE_ENV is "test"', () => {
    expect(() =>
      assertSeedAllowed({ ...VALID_ENV, nodeEnv: 'test' }),
    ).not.toThrow();
  });

  it('does NOT throw when NODE_ENV is "development"', () => {
    expect(() =>
      assertSeedAllowed({ ...VALID_ENV, nodeEnv: 'development' }),
    ).not.toThrow();
  });

  it('does NOT throw when NODE_ENV is undefined (local dev, no env set)', () => {
    expect(() =>
      assertSeedAllowed({ ...VALID_ENV, nodeEnv: undefined }),
    ).not.toThrow();
  });

  // ── Condition (c): KF_ALLOW_SEED=1 must be explicitly set ────────────────
  it('throws when allowSeed is false', () => {
    expect(() =>
      assertSeedAllowed({ ...VALID_ENV, allowSeed: false }),
    ).toThrow(/KF_ALLOW_SEED is not set/);
  });

  // ── Multiple failures accumulate in the thrown message ────────────────────
  it('throws and lists ALL failing conditions when multiple are absent', () => {
    // Simulates the worst case: generic DB name, NODE_ENV=production, no opt-in
    const err = (() => {
      try {
        assertSeedAllowed({
          dbName: 'kineticflux',
          nodeEnv: 'production',
          allowSeed: false,
        });
      } catch (e) {
        return e as Error;
      }
    })();

    expect(err).toBeDefined();
    expect(err!.message).toMatch(/does not end with "_test"/);
    expect(err!.message).toMatch(/production-class environment/);
    expect(err!.message).toMatch(/KF_ALLOW_SEED is not set/);
  });

  it('throws with a message that identifies the seed as the source of the risk', () => {
    const err = (() => {
      try {
        assertSeedAllowed({ ...VALID_ENV, dbName: 'kineticflux' });
      } catch (e) {
        return e as Error;
      }
    })();
    expect(err!.message).toMatch(/privileged accounts/);
    expect(err!.message).toMatch(/seed.setup/);
  });
});
