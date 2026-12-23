-- ---------------------------------------------------------------------------
-- rbac-accounts.sql — idempotent test-data seed for the live RBAC e2e suite.
--
-- Provisions one account per org role (Viewer/Operator/Member/Admin/Owner) in
-- Acme, plus a platform-scoped Platform Admin, plus the cross-org fixtures
-- (a second-org membership + a Globex flow) the isolation cases need.
--
-- Source of truth: meta/todo_and_plans/2026-06-05-web-ga-review/cases/13-rbac-matrix.md §Setup.
--
-- All new accounts share one password: the one that the suite reads from the
-- KF_TEST_PASSWORD environment variable. It is not written here, and we do NOT
-- hash it here either, for bcrypt is non-deterministic in SQL. Instead we COPY
-- the bcrypt hash from an account already proven to use that password (bryce@redbricksoftware.com — the suite's
-- default super-admin login). That keeps a single shared password for the whole
-- roster and survives DB resets (re-run safe).
--
-- Run standalone:  npm run e2e:live:seed   (web/)
-- Auto-run:        the `seed` Playwright project (playwright.live.config.ts)
--                  applies this before the chromium project on every e2e:live.
--
-- No hardcoded UUIDs: orgs resolve by slug, roles by roleENUM, the password
-- source by email — so this file needs no edits after a DB wipe.
-- ---------------------------------------------------------------------------

BEGIN;

-- 1. Create the 6 role accounts, copying the proven bcrypt(KF_TEST_PASSWORD) hash. ---
INSERT INTO users ("emailOrUserName", name, "hashedPassword", "userVerified", "isAccountActive", "tokenVersion")
SELECT v.email, v.name, src.hp, true, true, 0
FROM (VALUES
  ('brycedeneen+viewer@gmail.com',    'RBAC Viewer'),
  ('brycedeneen+operator@gmail.com',  'RBAC Operator'),
  ('brycedeneen+member@gmail.com',    'RBAC Member'),
  ('brycedeneen+admin2@gmail.com',    'RBAC Admin'),
  ('brycedeneen+owner@gmail.com',     'RBAC Owner'),
  ('brycedeneen+platadmin@gmail.com', 'RBAC Platform Admin'),
  -- Owner of the dedicated QA Test Org (Acme's vault is inaccessible for
  -- brycedeneen, so vault/secrets/connectors testing uses this fresh org).
  ('brycedeneen+qaowner@gmail.com',   'QA Org Owner')
) AS v(email, name)
CROSS JOIN (SELECT "hashedPassword" AS hp FROM users WHERE "emailOrUserName" = 'bryce@redbricksoftware.com') src
ON CONFLICT DO NOTHING;          -- UQ_users_emailOrUserName (functional lower(email))

-- Re-sync password + active state every run so a partial prior seed can't leave
-- a stale hash / deactivated account behind.
UPDATE users
SET "hashedPassword" = (SELECT "hashedPassword" FROM users WHERE "emailOrUserName" = 'bryce@redbricksoftware.com'),
    "userVerified"   = true,
    "isAccountActive" = true
WHERE "emailOrUserName" LIKE 'brycedeneen+%@gmail.com';

-- 2. Org-scoped Acme memberships: Viewer / Operator / Member / Admin / Owner. ---
INSERT INTO role_memberships ("userId", "roleId", "organizationId", "isActive")
SELECT u."userId", r."roleId",
       (SELECT "organizationId" FROM organizations WHERE slug = 'acme-inc'),
       true
FROM (VALUES
  ('brycedeneen+viewer@gmail.com',   'VIEWER'),
  ('brycedeneen+operator@gmail.com', 'OPERATOR'),
  ('brycedeneen+member@gmail.com',   'MEMBER'),
  ('brycedeneen+admin2@gmail.com',   'ADMIN'),
  ('brycedeneen+owner@gmail.com',    'OWNER')
) AS m(email, roleenum)
JOIN users u ON u."emailOrUserName" = m.email
JOIN roles r ON r."roleENUM"::text = m.roleenum
ON CONFLICT ON CONSTRAINT "UQ_role_memberships_user_role_org" DO NOTHING;

-- 3. Platform-scoped (organizationId IS NULL) Platform Admin. -----------------
--    NULL-org dupes are guarded by the partial index UQ_role_memberships_user_role_platform,
--    which ON CONFLICT can't infer by name, so use NOT EXISTS.
INSERT INTO role_memberships ("userId", "roleId", "organizationId", "isActive")
SELECT u."userId", r."roleId", NULL, true
FROM users u, roles r
WHERE u."emailOrUserName" = 'brycedeneen+platadmin@gmail.com'
  AND r."roleENUM" = 'PLATFORM_ADMIN'
  AND NOT EXISTS (
    SELECT 1 FROM role_memberships rm
     WHERE rm."userId" = u."userId" AND rm."roleId" = r."roleId" AND rm."organizationId" IS NULL
  );

-- 3a. Give the default e2e account (super-admin bryce) an Acme membership so the
--     fixture has an ACTIVE ORG. Without it, ambient-org pages (/home dashboard,
--     /secrets) can't resolve an org and don't render their UI — which failed a
--     swath of the existing org-scoped specs (ENV-2). Admin (not Owner) so it
--     can't delete the org. Super-admin powers are unchanged (additive).
INSERT INTO role_memberships ("userId", "roleId", "organizationId", "isActive")
SELECT u."userId", r."roleId",
       (SELECT "organizationId" FROM organizations WHERE slug = 'acme-inc'),
       true
FROM users u, roles r
WHERE u."emailOrUserName" = 'bryce@redbricksoftware.com' AND r."roleENUM" = 'ADMIN'
ON CONFLICT ON CONSTRAINT "UQ_role_memberships_user_role_org" DO NOTHING;

-- 3b. Dedicated QA Test Org + its Owner (fresh org for vault/secrets/connectors
--     testing — Acme's vault is inaccessible for brycedeneen). Org keyed by slug.
INSERT INTO organizations (name, slug)
SELECT 'QA Test Org', 'qa-test-org'
WHERE NOT EXISTS (SELECT 1 FROM organizations WHERE slug = 'qa-test-org');

INSERT INTO role_memberships ("userId", "roleId", "organizationId", "isActive")
SELECT u."userId", r."roleId",
       (SELECT "organizationId" FROM organizations WHERE slug = 'qa-test-org'),
       true
FROM users u, roles r
WHERE u."emailOrUserName" = 'brycedeneen+qaowner@gmail.com' AND r."roleENUM" = 'OWNER'
ON CONFLICT ON CONSTRAINT "UQ_role_memberships_user_role_org" DO NOTHING;

-- 4. Cross-org fixture (a): +member is also a Viewer in Globex (org-switcher). -
INSERT INTO role_memberships ("userId", "roleId", "organizationId", "isActive")
SELECT u."userId", r."roleId",
       (SELECT "organizationId" FROM organizations WHERE slug = 'globex-corp'),
       true
FROM users u, roles r
WHERE u."emailOrUserName" = 'brycedeneen+member@gmail.com' AND r."roleENUM" = 'VIEWER'
ON CONFLICT ON CONSTRAINT "UQ_role_memberships_user_role_org" DO NOTHING;

-- 5. Cross-org fixture (b): a Globex flow + published version, so an Acme-scoped
--    user has a real cross-org flow to be denied on (RBAC-15/16).
INSERT INTO flows ("organizationId", name, "isActive")
SELECT o."organizationId", 'Globex secret flow', true
FROM organizations o
WHERE o.slug = 'globex-corp'
  AND NOT EXISTS (
    SELECT 1 FROM flows f WHERE f."organizationId" = o."organizationId" AND f.name = 'Globex secret flow'
  );

INSERT INTO flow_versions ("organizationId", "flowId", "versionNumber", data, "createdByUserId", "publishedAt")
SELECT f."organizationId", f."flowId", 1,
       '{"edges":[],"nodes":[],"viewport":{"x":0,"y":0,"zoom":1}}'::jsonb,
       u."userId", now()
FROM flows f, users u
WHERE f.name = 'Globex secret flow'
  AND u."emailOrUserName" = 'bryce@redbricksoftware.com'
  AND NOT EXISTS (
    SELECT 1 FROM flow_versions v WHERE v."flowId" = f."flowId" AND v."versionNumber" = 1
  );

UPDATE flows f
SET "publishedVersionId" = v."flowVersionId",
    "draftVersionId"     = v."flowVersionId"
FROM flow_versions v
WHERE v."flowId" = f."flowId" AND v."versionNumber" = 1
  AND f.name = 'Globex secret flow'
  AND f."publishedVersionId" IS NULL;

-- 6. Seed runs on the Acme "happy path flow" so the Logs page has rows:
--    a QUEUED run (cancellable → exercises the per-row Cancel control, which is
--    gated only by status, not canExecute — FINDING ST-RBAC-1) and a FAILED run
--    (failed-run / inspect cases). Idempotent: one per status per flow.
INSERT INTO flow_runs ("organizationId", "flowId", status, "triggeredBy", "priorityTier", "flowSnapshot", inputs)
SELECT f."organizationId", f."flowId", 'QUEUED', 'MANUAL_UI', 'DEFAULT', '{}'::jsonb, '{}'::jsonb
FROM flows f
JOIN organizations o ON o."organizationId" = f."organizationId" AND o.slug = 'acme-inc'
WHERE f.name = 'happy path flow'
  AND NOT EXISTS (SELECT 1 FROM flow_runs r WHERE r."flowId" = f."flowId" AND r.status = 'QUEUED');

INSERT INTO flow_runs ("organizationId", "flowId", status, "triggeredBy", "priorityTier", "flowSnapshot", inputs)
SELECT f."organizationId", f."flowId", 'FAILED', 'MANUAL_UI', 'DEFAULT', '{}'::jsonb, '{}'::jsonb
FROM flows f
JOIN organizations o ON o."organizationId" = f."organizationId" AND o.slug = 'acme-inc'
WHERE f.name = 'happy path flow'
  AND NOT EXISTS (SELECT 1 FROM flow_runs r WHERE r."flowId" = f."flowId" AND r.status = 'FAILED');

COMMIT;

-- 7. Verify (prints the roster — 8+ logical rows expected). -------------------
SELECT u."emailOrUserName", r.name AS role, rm."organizationId", rm."isActive"
FROM role_memberships rm
JOIN users u ON u."userId" = rm."userId"
JOIN roles r ON r."roleId" = rm."roleId"
WHERE (u."emailOrUserName" LIKE 'brycedeneen+%@gmail.com'
       OR u."emailOrUserName" IN ('brycedeneen@gmail.com', 'bryce@redbricksoftware.com'))
  AND rm."isActive" = true
ORDER BY u."emailOrUserName", role;
