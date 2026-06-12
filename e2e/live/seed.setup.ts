import { test as setup, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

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
// ---------------------------------------------------------------------------

const PG_CONTAINER = process.env.KF_PG_CONTAINER ?? 'postgresdb';
const PG_DB = process.env.KF_PG_DB ?? 'kineticflux';
const PG_USER = process.env.KF_PG_USER ?? 'postgres';

// web-02-F1 / web-01-F2: Refuse to seed against what looks like a production or
// shared database.  The seed injects known-credential privileged accounts (incl.
// PLATFORM_ADMIN) and must never run against a non-throwaway DB.
// Allow: local DB names that end in _test, or an explicit KF_ALLOW_SEED=1 env flag.
// Block: the generic 'kineticflux' DB name without explicit opt-in.
const ALLOW_SEED = process.env.KF_ALLOW_SEED === '1';
if (!ALLOW_SEED && !PG_DB.endsWith('_test') && PG_DB !== 'postgres') {
  // In CI this must always be opted into explicitly via KF_ALLOW_SEED=1.
  // In local dev, a developer who hasn't set KF_PG_DB to a *_test name gets a
  // hard error rather than silently mutating their dev DB.
  throw new Error(
    `[seed.setup] Refusing to run against DB "${PG_DB}". ` +
    'This seed injects known-credential privileged accounts. ' +
    'Either set KF_PG_DB to a *_test database name, or set KF_ALLOW_SEED=1 ' +
    'to confirm you are targeting a disposable local DB.',
  );
}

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
