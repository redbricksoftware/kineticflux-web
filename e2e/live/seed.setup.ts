import { test as setup, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { assertSeedAllowed } from '../../src/lib/e2eSeedGuard';

// ---------------------------------------------------------------------------
// seed.setup.ts — Playwright `setup` project. Runs ONCE before the chromium
// project (declared as a dependency in playwright.live.config.ts).
//
// Applies seed/rbac-accounts.sql against the local Postgres container so the
// RBAC role accounts + cross-org fixtures exist. Idempotent — safe on every run,
// and self-heals after a DB reset (the gap that left the suite's old hardcoded
// IDs dangling, FINDINGS ST-INFRA-1/2/3).
//
// Assumes the local docker stack (container `postgresdb`) — the same assumption
// the whole live suite + README §2 already make. Override the container/db with
// KF_PG_CONTAINER / KF_PG_DB if your stack differs.
//
// web-01-F2: Fail-closed guard — ALL THREE conditions must be satisfied:
//   (a) KF_PG_DB must end with "_test"
//   (b) NODE_ENV must not be "production" or "staging"
//   (c) KF_ALLOW_SEED=1 must be explicitly set
// See src/lib/e2eSeedGuard.ts for the unit-tested guard logic.
// ---------------------------------------------------------------------------

const PG_CONTAINER = process.env.KF_PG_CONTAINER ?? 'postgresdb';
const PG_DB = process.env.KF_PG_DB ?? 'kineticflux';
const PG_USER = process.env.KF_PG_USER ?? 'postgres';

// web-01-F2: Fail-closed guard — throws if ANY of the three safety conditions
// is not met. See src/lib/e2eSeedGuard.ts for the full logic and unit tests.
assertSeedAllowed({
  dbName: PG_DB,
  nodeEnv: process.env.NODE_ENV,
  allowSeed: process.env.KF_ALLOW_SEED === '1',
});

setup('provision RBAC role accounts + cross-org fixtures', () => {
  // e2e:live runs from web/, so the SQL is resolvable from cwd.
  const sqlPath = path.join(process.cwd(), 'e2e', 'live', 'seed', 'rbac-accounts.sql');
  const sql = readFileSync(sqlPath, 'utf8');

  let output: string;
  try {
    output = execFileSync(
      'docker',
      ['exec', '-i', PG_CONTAINER, 'psql', '-U', PG_USER, '-d', PG_DB, '-P', 'pager=off', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
      { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
    );
  } catch (err) {
    const e = err as { stderr?: string; stdout?: string; message: string };
    throw new Error(
      `RBAC seed failed. Is the '${PG_CONTAINER}' Postgres container up?\n` +
        `${e.stderr ?? ''}${e.stdout ?? ''}${e.message}`,
      { cause: err },
    );
  }

  // The seed ends with a verification SELECT; assert the roster landed.
  // Expect the 5 org roles + platform admin + super admin to be present.
  for (const email of [
    'brycedeneen+viewer@gmail.com',
    'brycedeneen+operator@gmail.com',
    'brycedeneen+member@gmail.com',
    'brycedeneen+admin2@gmail.com',
    'brycedeneen+owner@gmail.com',
    'brycedeneen+platadmin@gmail.com',
  ]) {
    expect(output, `seed roster missing ${email}\n${output}`).toContain(email);
  }
});
