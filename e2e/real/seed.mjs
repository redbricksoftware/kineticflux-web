#!/usr/bin/env node
/**
 * Pure-HTTP bootstrap for the isolated real-stack browser suite.
 *
 * Uses only svc HTTP APIs and Mailpit's inbox API — never execs into Postgres
 * directly and refuses to run unless the database name ends with `_test`,
 * NODE_ENV is not production/staging, and KF_ALLOW_SEED=1 is set explicitly.
 */
import { writeFileSync } from 'node:fs';

const DB_NAME = process.env.KF_E2E_PG_DB || '';
const NODE_ENV = (process.env.NODE_ENV || '').trim().toLowerCase();
const ALLOW_SEED = process.env.KF_ALLOW_SEED === '1';
const SVC_URL = (process.env.KF_E2E_SVC_URL || 'http://127.0.0.1:13000').replace(/\/+$/, '');
const MAILPIT_URL = (process.env.KF_E2E_MAILPIT_URL || 'http://127.0.0.1:18025').replace(/\/+$/, '');
const STATE_FILE = process.env.KF_E2E_STATE_FILE || '';
const SUPER_ADMIN_EMAIL = process.env.KF_E2E_SUPER_ADMIN_EMAIL || 'superadmin@e2e.invalid';
const TEST_PASSWORD = process.env.KF_E2E_PASSWORD || '';

function assertSafe() {
  if (!DB_NAME.endsWith('_test')) {
    throw new Error(`Refusing to seed: KF_E2E_PG_DB ('${DB_NAME}') must end with '_test'.`);
  }
  if (NODE_ENV === 'production' || NODE_ENV === 'staging') {
    throw new Error(`Refusing to seed: NODE_ENV='${NODE_ENV}' is not allowed.`);
  }
  if (!ALLOW_SEED) {
    throw new Error('Refusing to seed: KF_ALLOW_SEED=1 must be set explicitly.');
  }
  if (!TEST_PASSWORD.trim()) {
    throw new Error('Refusing to seed: KF_E2E_PASSWORD is required.');
  }
  if (!STATE_FILE) {
    throw new Error('Refusing to seed: KF_E2E_STATE_FILE is required.');
  }
}

async function api(method, path, { token, body } = {}) {
  const res = await fetch(`${SVC_URL}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }
  if (!res.ok) {
    throw new Error(`${method} ${path} failed (${res.status}): ${typeof json === 'string' ? json : JSON.stringify(json)}`);
  }
  return json;
}

async function waitForPasswordToken(email) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const listRes = await fetch(`${MAILPIT_URL}/api/v1/messages`);
    if (listRes.ok) {
      const data = await listRes.json();
      const messages = data.messages || [];
      const match = messages.find((m) => (m.To || []).some((t) => String(t.Address).toLowerCase() === email.toLowerCase()));
      if (match) {
        const msgRes = await fetch(`${MAILPIT_URL}/api/v1/message/${match.ID}`);
        if (msgRes.ok) {
          const msg = await msgRes.json();
          const haystack = `${msg.Text || ''}\n${msg.HTML || ''}`;
          const tokenMatch = /\/reset#token=([A-Za-z0-9._-]+)/.exec(haystack);
          if (tokenMatch) return tokenMatch[1];
        }
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for set-password email for ${email} in Mailpit`);
}

async function createAndActivateUser(adminToken, email, name) {
  const created = await api('POST', '/admin/users', {
    token: adminToken,
    body: { emailOrUserName: email, name },
  });
  const token = await waitForPasswordToken(email);
  await api('POST', '/auth/password-reset/confirm', {
    body: { token, newPassword: TEST_PASSWORD },
  });
  return { userId: created.userId, email, name };
}

async function clearMailpit() {
  const res = await fetch(`${MAILPIT_URL}/api/v1/messages`, { method: 'DELETE' });
  if (!res.ok) {
    throw new Error(`Failed to clear Mailpit messages (${res.status})`);
  }
}

async function main() {
  assertSafe();

  const login = await api('POST', '/auth/login', {
    body: { emailOrUserName: SUPER_ADMIN_EMAIL, password: TEST_PASSWORD },
  });
  const adminToken = login.accessToken;
  if (!adminToken) throw new Error('Super-admin login returned no accessToken');

  const orgAOwner = await createAndActivateUser(adminToken, 'owner-a@e2e.invalid', 'Org A Owner');
  const orgAOperator = await createAndActivateUser(adminToken, 'operator-a@e2e.invalid', 'Org A Operator');
  const orgAViewer = await createAndActivateUser(adminToken, 'viewer-a@e2e.invalid', 'Org A Viewer');
  const orgBOwner = await createAndActivateUser(adminToken, 'owner-b@e2e.invalid', 'Org B Owner');

  const orgA = await api('POST', '/organizations', {
    token: adminToken,
    body: { name: 'E2E Org A', slug: 'e2e-org-a', firstOwnerEmail: orgAOwner.email },
  });
  const orgB = await api('POST', '/organizations', {
    token: adminToken,
    body: { name: 'E2E Org B', slug: 'e2e-org-b', firstOwnerEmail: orgBOwner.email },
  });

  // Lower Org A's schedule floor via the normal platform-admin route so the
  // schedule test can fire within ~35–45 seconds instead of 15 minutes.
  await api('PATCH', `/admin/organizations/${orgA.organizationId}/run-settings`, {
    token: adminToken,
    body: { runsMinScheduleIntervalSeconds: 30 },
  });

  const ownerLogin = await api('POST', '/auth/login', {
    body: { emailOrUserName: orgAOwner.email, password: TEST_PASSWORD },
  });
  const orgAOwnerToken = ownerLogin.accessToken;
  if (!orgAOwnerToken) throw new Error('Org A owner login returned no accessToken');

  await api('POST', `/organizations/${orgA.organizationId}/memberships`, {
    token: orgAOwnerToken,
    body: { userId: orgAOperator.userId, roleENUM: 'OPERATOR' },
  });
  await api('POST', `/organizations/${orgA.organizationId}/memberships`, {
    token: orgAOwnerToken,
    body: { userId: orgAViewer.userId, roleENUM: 'VIEWER' },
  });

  // Leave Mailpit clean so the invitation journey reads only its own email.
  await clearMailpit();

  const state = {
    orgA: { id: orgA.organizationId, name: orgA.name },
    orgB: { id: orgB.organizationId, name: orgB.name },
    users: {
      superAdmin: { email: SUPER_ADMIN_EMAIL },
      orgAOwner,
      orgAOperator,
      orgAViewer,
      orgBOwner,
    },
  };
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), { mode: 0o600 });
  process.stdout.write(JSON.stringify({ msg: 'e2e_seed_complete', orgA: state.orgA.id, orgB: state.orgB.id }) + '\n');
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
