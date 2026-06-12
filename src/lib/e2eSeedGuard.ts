/**
 * e2eSeedGuard.ts — fail-closed guard for the live e2e seed (web-01-F2).
 *
 * The seed (e2e/live/seed.setup.ts) injects known-credential privileged
 * accounts (including PLATFORM_ADMIN) and must NEVER run against a
 * non-throwaway database.  This module extracts the guard as a pure function
 * so it can be unit-tested without invoking docker or psql.
 *
 * ALL three conditions must be satisfied before the seed is allowed to run:
 *   (a) Target database name ends with "_test"
 *   (b) NODE_ENV is NOT a production-class value ("production" | "staging")
 *   (c) KF_ALLOW_SEED=1 is explicitly set (opt-in confirmation)
 *
 * Fail-closed: if ANY condition is absent the function throws.
 */

export interface SeedGuardEnv {
  /** Target database name (e.g. from KF_PG_DB env). */
  dbName: string;
  /** NODE_ENV value (may be undefined). */
  nodeEnv: string | undefined;
  /** Whether KF_ALLOW_SEED=1 was set. */
  allowSeed: boolean;
}

/**
 * Validates all three conditions and throws a descriptive Error if any fails.
 * MUST be called before executing any seed SQL.
 */
export function assertSeedAllowed({ dbName, nodeEnv, allowSeed }: SeedGuardEnv): void {
  const failures: string[] = [];

  // (a) DB name must end with "_test".
  if (!dbName.endsWith('_test')) {
    failures.push(
      `(a) DB name "${dbName}" does not end with "_test". ` +
        'The seed injects privileged accounts and must only run against a disposable test DB. ' +
        'Set KF_PG_DB to a database whose name ends with "_test".',
    );
  }

  // (b) NODE_ENV must not be a production-class environment.
  const isProductionEnv =
    nodeEnv === 'production' || nodeEnv === 'staging';
  if (isProductionEnv) {
    failures.push(
      `(b) NODE_ENV="${nodeEnv}" is a production-class environment. ` +
        'Seeding in production or staging is forbidden (would inject known-credential accounts).',
    );
  }

  // (c) Explicit opt-in via KF_ALLOW_SEED=1 must be set.
  if (!allowSeed) {
    failures.push(
      '(c) KF_ALLOW_SEED is not set to "1". ' +
        'Set KF_ALLOW_SEED=1 to confirm you are targeting a disposable local test DB.',
    );
  }

  if (failures.length > 0) {
    throw new Error(
      '[seed.setup] Refusing to run — seed guard check failed:\n' +
        failures.map((f) => `  - ${f}`).join('\n') +
        '\n\nThe e2e seed injects known-credential privileged accounts. ' +
        'It must ONLY run against a "*_test" database, in a non-production ' +
        'environment, with KF_ALLOW_SEED=1 explicitly set.',
    );
  }
}
