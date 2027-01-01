import { test, expect, type Page } from '@playwright/test';

const ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const INVITED_ORG_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

interface XhrInstallOptions {
  authenticated?: boolean;
  userEmail?: string;
  userName?: string;
  permissions?: string[];
  locale?: 'en' | 'es' | 'fr';
  theme?: 'light' | 'dark';
  mailSetUp?: boolean;
  grantableRoles?: string[];
  initialInvitations?: Array<Record<string, unknown>>;
  createInvitationSent?: boolean;
  previewResponse?: Record<string, unknown>;
  acceptStatus?: number;
  acceptBody?: Record<string, unknown>;
  acceptNewStatus?: number;
  acceptNewBody?: Record<string, unknown>;
  postLoginPermissions?: string[];
  onRefreshOrgs?: Array<Record<string, unknown>>;
}

async function installMockXhr(page: Page, opts: XhrInstallOptions) {
  await page.addInitScript(
    ({ orgId, invitedOrgId, options }) => {
      try {
        if (options.locale) {
          localStorage.setItem('i18nextLng', options.locale);
          localStorage.setItem('kf.lang', options.locale);
        }
        if (options.theme) {
          localStorage.setItem(
            'kf-theme',
            JSON.stringify({ state: { pref: options.theme }, version: 0 }),
          );
        }
      } catch {
        // ignore storage errors
      }

      const log: Array<{ method: string; path: string; body?: unknown }> = [];
      const unmocked: Array<string> = [];
      (window as unknown as Record<string, unknown>)['__xhrLog'] = log;
      (window as unknown as Record<string, unknown>)['__unmocked'] = unmocked;

      const b64u = (v: unknown) =>
        btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const makeToken = (
        email: string,
        perms: Array<{ organizationId: string; permissions: string[] }>,
      ) => {
        const now = Math.floor(Date.now() / 1000);
        return `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({
          sub: '33333333-3333-3333-3333-333333333333',
          username: email,
          iat: now,
          auth_time: now,
          exp: now + 900,
          tokenVersion: 0,
          userPermissions: perms,
        })}.${b64u('mock-sig')}`;
      };

      let signedIn = Boolean(options.authenticated);
      let currentEmail = options.userEmail ?? 'owner@acme.com';
      let currentName = options.userName ?? 'Org Owner';
      const currentPerms = options.permissions ?? [];
      let acceptedOnce = false;
      const members: Array<Record<string, unknown>> = [
        {
          roleMembershipId: 'mem-1',
          userId: 'u-1',
          user: {
            userId: 'u-1',
            name: 'Bryce Owner',
            emailOrUserName: 'owner@acme.com',
            isAccountActive: true,
          },
          roleId: 'role-owner',
          role: { roleId: 'role-owner', roleENUM: 'OWNER', name: 'Owner' },
          organizationId: orgId,
          isActive: true,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        {
          roleMembershipId: 'mem-2',
          userId: 'u-2',
          user: {
            userId: 'u-2',
            name: 'Alice Member',
            emailOrUserName: 'alice@acme.com',
            isAccountActive: true,
          },
          roleId: 'role-member',
          role: { roleId: 'role-member', roleENUM: 'MEMBER', name: 'Member' },
          organizationId: orgId,
          isActive: true,
          createdAt: '2026-02-01T00:00:00.000Z',
        },
      ];
      const invitations: Array<Record<string, unknown>> = [...(options.initialInvitations ?? [])];
      const mailSetUp = options.mailSetUp ?? true;
      const grantableRoles = options.grantableRoles ?? ['VIEWER', 'MEMBER', 'OPERATOR'];

      const userObj = () => ({
        userId: '33333333-3333-3333-3333-333333333333',
        emailOrUserName: currentEmail,
        name: currentName,
        preferredLanguage: options.locale ?? 'en',
        preferredTheme: options.theme ?? 'light',
        isAccountActive: true,
        mustChangePassword: false,
      });

      const activePermsList = () => {
        const list = [{ organizationId: orgId, permissions: currentPerms }];
        if (acceptedOnce && options.postLoginPermissions) {
          list.push({ organizationId: invitedOrgId, permissions: options.postLoginPermissions });
        }
        return list;
      };

      const orgsList = () => {
        if (acceptedOnce && options.onRefreshOrgs) return options.onRefreshOrgs;
        return [
          {
            organizationId: orgId,
            name: 'Acme Inc',
            slug: 'acme-inc',
            status: 'ACTIVE',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ];
      };

      const origOpen = XMLHttpRequest.prototype.open;
      const origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...rest: unknown[]) {
        (this as unknown as Record<string, string>)['__m'] = String(method).toUpperCase();
        (this as unknown as Record<string, string>)['__u'] = String(url);
        return (origOpen as unknown as (...args: unknown[]) => void).apply(this, [method, url, ...rest]);
      };
      XMLHttpRequest.prototype.send = function (
        body?: Document | XMLHttpRequestBodyInit | null,
        ...rest: unknown[]
      ) {
        const rawUrl = (this as unknown as Record<string, string>)['__u'] ?? '';
        const method = (this as unknown as Record<string, string>)['__m'] ?? 'GET';
        let parsed: URL;
        try {
          parsed = new URL(rawUrl, window.location.origin);
        } catch {
          return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
        }
        const path = parsed.pathname;
        let parsedBody: unknown = undefined;
        if (typeof body === 'string' && body.length > 0) {
          try {
            parsedBody = JSON.parse(body);
          } catch {
            parsedBody = body;
          }
        }
        log.push({ method, path, body: parsedBody });

        const respond = (status: number, data: unknown) => {
          const text = data === null ? '' : JSON.stringify(data);
          Object.defineProperty(this, 'readyState', { value: 4, configurable: true });
          Object.defineProperty(this, 'status', { value: status, configurable: true });
          Object.defineProperty(this, 'responseText', { value: text, configurable: true });
          Object.defineProperty(this, 'response', { value: text, configurable: true });
          Object.defineProperty(this, 'responseURL', { value: parsed.toString(), configurable: true });
          setTimeout(() => {
            this.dispatchEvent(new Event('readystatechange'));
            this.dispatchEvent(new Event('load'));
            this.dispatchEvent(new Event('loadend'));
          }, 0);
        };

        if (path === '/auth/refresh_token' && method === 'POST') {
          if (!signedIn) return respond(401, { message: 'No session' });
          return respond(200, {
            accessToken: makeToken(currentEmail, activePermsList()),
            user: userObj(),
          });
        }
        if (path === '/auth/login' && method === 'POST') {
          const req = (parsedBody ?? {}) as { emailOrUserName?: string };
          signedIn = true;
          currentEmail = req.emailOrUserName ?? currentEmail;
          currentName = 'Ada Lovelace';
          return respond(200, {
            accessToken: makeToken(currentEmail, activePermsList()),
            user: userObj(),
          });
        }
        if (path === '/auth/logout' && method === 'POST') {
          signedIn = false;
          return respond(204, null);
        }
        if (path === '/auth/useraccess') {
          return respond(200, { userPermissions: activePermsList() });
        }
        if (path === '/organizations' && method === 'GET') {
          return respond(200, { items: orgsList(), total: orgsList().length, page: 1, pageSize: 50 });
        }
        if (path === `/organizations/${orgId}` && method === 'GET') {
          return respond(200, orgsList()[0]);
        }
        if (path === `/organizations/${invitedOrgId}` && method === 'GET') {
          return respond(200, orgsList().find((o) => o['organizationId'] === invitedOrgId) ?? orgsList()[0]);
        }
        if ((path === `/organizations/${orgId}/flows` || path === `/organizations/${invitedOrgId}/flows`) && method === 'GET') {
          return respond(200, { items: [], total: 0, page: 1, pageSize: 50 });
        }
        if (path.includes('/consent/pending')) return respond(200, []);
        if (path.includes('/notifications/unread-count')) return respond(200, { count: 0 });
        if (path.includes('/notifications')) return respond(200, { items: [], nextCursor: null });
        if (path.includes('/dashboard/kpis')) {
          const zero = { current: 0, previous: 0, deltaPct: 0, deltaDirection: 'FLAT' };
          return respond(200, {
            activeConnectors: zero,
            eventsPerMin: zero,
            errorRatePct: zero,
            avgLatencyMs: zero,
            slaCompliancePct: zero,
          });
        }
        if (path.includes('/dashboard/')) return respond(200, []);
        if (path.includes('/credits')) {
          return respond(200, {
            configured: false,
            balanceMicrocredits: 0,
            monthlyQuotaMicrocredits: 0,
          });
        }

        if (path === `/organizations/${orgId}/memberships` && method === 'GET') {
          return respond(200, {
            items: members,
            total: members.length,
            page: 1,
            pageSize: 20,
          });
        }
        const memberPatchMatch = path.match(new RegExp(`^/organizations/${orgId}/memberships/([^/]+)$`));
        if (memberPatchMatch && method === 'PATCH') {
          const req = (parsedBody ?? {}) as { roleENUM?: string; isActive?: boolean };
          const target = members.find((m) => m['roleMembershipId'] === memberPatchMatch[1]);
          if (target) {
            if (req.roleENUM) {
              target['role'] = {
                roleId: `role-${req.roleENUM.toLowerCase()}`,
                roleENUM: req.roleENUM,
                name: req.roleENUM,
              };
            }
            if (typeof req.isActive === 'boolean') target['isActive'] = req.isActive;
          }
          return respond(200, target ?? {});
        }
        if (memberPatchMatch && method === 'DELETE') {
          const idx = members.findIndex((m) => m['roleMembershipId'] === memberPatchMatch[1]);
          if (idx >= 0) members.splice(idx, 1);
          return respond(204, null);
        }

        if (path === `/organizations/${orgId}/invitations` && method === 'GET') {
          return respond(200, { items: invitations, mailSetUp, grantableRoles });
        }
        if (path === `/organizations/${orgId}/invitations` && method === 'POST') {
          const req = (parsedBody ?? {}) as { email: string; roleENUM: string };
          const created = {
            invitationId: `inv-${invitations.length + 1}`,
            email: req.email,
            roleENUM: req.roleENUM,
            invitedByUserId: 'u-1',
            invitedByName: 'Bryce Owner',
            expiresAt: '2027-01-08T00:00:00.000Z',
            createdAt: '2027-01-01T00:00:00.000Z',
            status: 'pending',
          };
          invitations.unshift(created);
          return respond(201, {
            ...created,
            mailSetUp,
            invitationSent: options.createInvitationSent ?? true,
          });
        }
        const resendMatch = path.match(new RegExp(`^/organizations/${orgId}/invitations/([^/]+)/resend$`));
        if (resendMatch && method === 'POST') {
          const id = resendMatch[1];
          const found = invitations.find((i) => i['invitationId'] === id) ?? {
            invitationId: id,
            email: 'retry@example.com',
            roleENUM: 'MEMBER',
            invitedByUserId: 'u-1',
            invitedByName: 'Bryce Owner',
            expiresAt: '2027-01-08T00:00:00.000Z',
            createdAt: '2027-01-01T00:00:00.000Z',
            status: 'pending',
          };
          return respond(200, { ...found, mailSetUp: true, invitationSent: true });
        }
        const delMatch = path.match(new RegExp(`^/organizations/${orgId}/invitations/([^/]+)$`));
        if (delMatch && method === 'DELETE') {
          const idx = invitations.findIndex((i) => i['invitationId'] === delMatch[1]);
          if (idx >= 0) invitations.splice(idx, 1);
          return respond(204, null);
        }

        if (path === '/invitations/preview' && method === 'POST') {
          return respond(200, options.previewResponse ?? { status: 'invalid' });
        }
        if (path === '/invitations/accept' && method === 'POST') {
          if ((options.acceptStatus ?? 200) >= 400) {
            return respond(
              options.acceptStatus ?? 422,
              options.acceptBody ?? { code: 'INVITATION_INVALID' },
            );
          }
          acceptedOnce = true;
          return respond(
            200,
            options.acceptBody ?? {
              organizationId: invitedOrgId,
              roleENUM: 'OPERATOR',
              roleMembershipId: 'mem-new',
            },
          );
        }
        if (path === '/invitations/accept-new' && method === 'POST') {
          if ((options.acceptNewStatus ?? 200) >= 400) {
            return respond(
              options.acceptNewStatus ?? 422,
              options.acceptNewBody ?? { code: 'INVITATION_INVALID' },
            );
          }
          acceptedOnce = true;
          const req = (parsedBody ?? {}) as { name?: string };
          currentName = req.name ?? 'New Member';
          signedIn = true;
          return respond(200, {
            organizationId: invitedOrgId,
            roleENUM: 'MEMBER',
            roleMembershipId: 'mem-new',
            accessToken: makeToken('newbie@example.com', [
              { organizationId: invitedOrgId, permissions: ['FLOW_READ'] },
            ]),
            user: { ...userObj(), emailOrUserName: 'newbie@example.com', name: currentName },
          });
        }

        unmocked.push(`${method} ${path}`);
        return respond(501, { message: `Unmocked: ${method} ${path}` });
      };

      const origFetch = window.fetch.bind(window);
      const notificationsStreamPaths = [orgId, invitedOrgId].map((id) => `/organizations/${id}/notifications/stream`);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const rawUrl =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        let parsed: URL;
        try {
          parsed = new URL(rawUrl, window.location.origin);
        } catch {
          return origFetch(input, init);
        }
        if (notificationsStreamPaths.includes(parsed.pathname)) {
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              const onAbort = () => {
                try {
                  controller.close();
                } catch {
                  // already closed
                }
              };
              init?.signal?.addEventListener('abort', onAbort, { once: true });
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          });
        }
        return origFetch(input, init);
      };
    },
    { orgId: ORG_ID, invitedOrgId: INVITED_ORG_ID, options: opts },
  );
}

test.describe('Organization members and email invitations', () => {
  let pageErrors: string[] = [];
  let consoleErrors: string[] = [];

  test.beforeEach(async ({ page }) => {
    pageErrors = [];
    consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Browser emits resource-level errors for intentional 401/409/422 mock responses.
        if (text.includes('Failed to load resource: the server responded with a status of 4')) return;
        const url = msg.location().url;
        // Offline/headless environments cannot reach external Google Fonts.
        if (
          url.startsWith('https://fonts.gstatic.com/') ||
          url.startsWith('https://fonts.googleapis.com/')
        ) {
          return;
        }
        consoleErrors.push(url ? `${text} (${url})` : text);
      }
    });
  });

  test.afterEach(async ({ page }) => {
    const unmocked = await page
      .evaluate(() => (window as unknown as Record<string, string[]>)['__unmocked'] ?? [])
      .catch(() => [] as string[]);
    expect(unmocked, 'Unexpected unmocked (501) requests').toEqual([]);
    expect(pageErrors, 'Unexpected page errors').toEqual([]);
    expect(consoleErrors, 'Unexpected console errors').toEqual([]);
  });

  test('org admin invites with grantable roles only, sees unsent warning, resends, and withdraws', async ({ page }) => {
    await installMockXhr(page, {
      authenticated: true,
      permissions: ['ORGANIZATION_READ', 'MEMBERSHIP_MANAGE', 'FLOW_READ'],
      grantableRoles: ['VIEWER', 'MEMBER', 'OPERATOR'],
      createInvitationSent: false,
      initialInvitations: [
        {
          invitationId: 'inv-expired',
          email: 'expired@example.com',
          roleENUM: 'VIEWER',
          invitedByUserId: 'u-1',
          invitedByName: 'Bryce Owner',
          expiresAt: '2026-12-20T00:00:00.000Z',
          createdAt: '2026-12-13T00:00:00.000Z',
          status: 'expired',
        },
      ],
    });

    await page.goto(`/organizations/${ORG_ID}/settings/members`);
    await expect(page.getByRole('heading', { name: 'Members' })).toBeVisible();
    await expect(page.locator('table').first().getByText('Bryce Owner')).toBeVisible();
    await expect(page.getByText('expired@example.com')).toBeVisible();

    // Open invite modal via keyboard, verify Escape closes it, then reopen via keyboard.
    const inviteBtn = page.getByRole('button', { name: 'Invite member' });
    await inviteBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await inviteBtn.focus();
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog');
    const roleOptions = await dialog.getByLabel('Role').locator('option').evaluateAll((els) =>
      els.map((el) => (el as HTMLOptionElement).value),
    );
    expect(roleOptions).toEqual(['VIEWER', 'MEMBER', 'OPERATOR']);
    await expect(dialog.getByText(/\bOPERATOR\b/)).toHaveCount(0);

    await dialog.getByLabel('Email address').fill('teammate@example.com');
    await dialog.getByLabel('Role').selectOption('OPERATOR');
    await expect(dialog.getByText(/Can start, stop and follow runs/i)).toBeVisible();
    await dialog.getByRole('button', { name: 'Send invitation' }).click();

    // Warning banner because invitationSent was false
    const warning = page.getByRole('alert').filter({ hasText: /email could not be sent/i });
    await expect(warning).toBeVisible();

    // Send again clears the warning
    await warning.getByRole('button', { name: 'Send again' }).click();
    await expect(warning).toBeHidden();

    // Withdraw the newly added invitation
    const row = page.locator('tr', { hasText: 'teammate@example.com' });
    await row.getByRole('button', { name: 'Withdraw' }).click();
    const confirm = page.getByRole('dialog');
    await confirm.getByRole('button', { name: 'Withdraw invitation' }).click();
    await expect(page.locator('table').getByText('teammate@example.com')).toBeHidden();

    const log = await page.evaluate(
      () =>
        ((window as unknown as Record<string, Array<{ method: string; path: string; body?: unknown }>>)[
          '__xhrLog'
        ]) ?? [],
    );
    const postInvite = log.find((e) => e.method === 'POST' && e.path === `/organizations/${ORG_ID}/invitations`);
    expect(postInvite?.body).toEqual({ email: 'teammate@example.com', roleENUM: 'OPERATOR' });
    expect(log.some((e) => e.method === 'POST' && e.path.endsWith('/resend'))).toBe(true);
    expect(log.some((e) => e.method === 'DELETE' && e.path.includes('/invitations/'))).toBe(true);
  });

  test('changes a member role within grantableRoles and removes a member with confirmation', async ({ page }) => {
    await installMockXhr(page, {
      authenticated: true,
      permissions: ['ORGANIZATION_READ', 'MEMBERSHIP_MANAGE', 'FLOW_READ'],
      grantableRoles: ['VIEWER', 'MEMBER', 'OPERATOR'],
    });

    await page.goto(`/organizations/${ORG_ID}/settings/members`);
    await expect(page.getByText('Alice Member')).toBeVisible();

    const aliceRow = page.locator('tr', { hasText: 'Alice Member' });
    await aliceRow.getByRole('button', { name: 'Member actions' }).click();
    await page.getByRole('menuitem', { name: 'Change role' }).click();

    const roleDialog = page.getByRole('dialog');
    const roleOptions = await roleDialog.getByLabel('Role').locator('option').evaluateAll((els) =>
      els.map((el) => (el as HTMLOptionElement).value),
    );
    expect(roleOptions).toEqual(['VIEWER', 'MEMBER', 'OPERATOR']);
    await roleDialog.getByLabel('Role').selectOption('OPERATOR');
    await expect(roleDialog.getByText(/Can start, stop and follow runs/i)).toBeVisible();
    await roleDialog.getByRole('button', { name: 'Save' }).click();
    await expect(roleDialog).toBeHidden();

    // Remove Alice Member via ConfirmDialog
    await aliceRow.getByRole('button', { name: 'Member actions' }).click();
    await page.getByRole('menuitem', { name: 'Remove' }).click();
    const confirm = page.getByRole('dialog');
    await confirm.getByRole('button', { name: 'Remove' }).click();
    await expect(page.locator('table').first().getByText('Alice Member')).toBeHidden();

    const log = await page.evaluate(
      () =>
        ((window as unknown as Record<string, Array<{ method: string; path: string; body?: unknown }>>)[
          '__xhrLog'
        ]) ?? [],
    );
    const patchCall = log.find((e) => e.method === 'PATCH' && e.path === `/organizations/${ORG_ID}/memberships/mem-2`);
    expect(patchCall?.body).toEqual({ roleENUM: 'OPERATOR' });
    expect(log.some((e) => e.method === 'DELETE' && e.path === `/organizations/${ORG_ID}/memberships/mem-2`)).toBe(true);
  });

  test('disables Invite member and explains why when mail is not set up', async ({ page }) => {
    await installMockXhr(page, {
      authenticated: true,
      permissions: ['ORGANIZATION_READ', 'MEMBERSHIP_MANAGE', 'FLOW_READ'],
      mailSetUp: false,
      grantableRoles: ['VIEWER', 'MEMBER'],
    });

    await page.goto(`/organizations/${ORG_ID}/settings/members`);
    await expect(page.getByRole('button', { name: 'Invite member' })).toBeDisabled();
    await expect(page.getByText(/Email delivery is not configured on this server/i)).toBeVisible();
  });

  test('hides Members navigation and denies direct access without MEMBERSHIP_MANAGE', async ({ page }) => {
    await installMockXhr(page, {
      authenticated: true,
      permissions: ['ORGANIZATION_READ', 'FLOW_READ'],
    });

    await page.goto(`/organizations/${ORG_ID}/settings/members`);
    await expect(page.getByText(/not authorized|permission/i).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /^Members$/i })).toHaveCount(0);
  });

  test('existing account: strips token, signs in via Enter, accepts, refreshes token before opening org', async ({ page }) => {
    await installMockXhr(page, {
      authenticated: false,
      previewResponse: {
        status: 'valid',
        organizationName: 'Northwind Labs',
        roleENUM: 'OPERATOR',
        email: 'ada@example.com',
        expiresAt: '2027-01-08T00:00:00.000Z',
        hasAccount: true,
      },
      postLoginPermissions: ['FLOW_READ'],
      onRefreshOrgs: [
        {
          organizationId: INVITED_ORG_ID,
          name: 'Northwind Labs',
          slug: 'northwind-labs',
          status: 'ACTIVE',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    await page.goto('/invite#token=secret-existing-token');
    await expect(page.getByText(/Northwind Labs/)).toBeVisible();
    expect(page.url()).not.toContain('secret-existing-token');

    const storageDump = await page.evaluate(() => `${JSON.stringify(localStorage)} ${JSON.stringify(sessionStorage)}`);
    expect(storageDump).not.toContain('secret-existing-token');

    await expect(page.getByText('Operator')).toBeVisible();
    await expect(page.getByText(/\bOPERATOR\b/)).toHaveCount(0);

    const passwordInput = page.getByLabel('Password');
    await passwordInput.fill('correct-horse');
    await passwordInput.press('Enter');

    await page.getByRole('button', { name: 'Accept invitation' }).click();
    await expect(page).toHaveURL(/\/home$/);

    const sequence = await page.evaluate(() =>
      ((window as unknown as Record<string, Array<{ method: string; path: string }>>)['__xhrLog'] ?? [])
        .filter((e) => e.path === '/invitations/accept' || e.path === '/auth/refresh_token')
        .map((e) => e.path),
    );
    const acceptIdx = sequence.indexOf('/invitations/accept');
    const refreshAfter = sequence.indexOf('/auth/refresh_token', acceptIdx + 1);
    expect(acceptIdx).toBeGreaterThanOrEqual(0);
    expect(refreshAfter).toBeGreaterThan(acceptIdx);
  });

  test('new account: creates account and accepts invitation into org', async ({ page }) => {
    await installMockXhr(page, {
      authenticated: false,
      previewResponse: {
        status: 'valid',
        organizationName: 'Northwind Labs',
        roleENUM: 'MEMBER',
        email: 'newbie@example.com',
        expiresAt: '2027-01-08T00:00:00.000Z',
        hasAccount: false,
      },
      onRefreshOrgs: [
        {
          organizationId: INVITED_ORG_ID,
          name: 'Northwind Labs',
          slug: 'northwind-labs',
          status: 'ACTIVE',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    await page.goto('/invite#token=secret-new-token');
    await page.getByLabel('Full name').fill('New Member');
    await page.getByLabel('New password', { exact: true }).fill('Correct!Horse99Battery#Staple');
    await page.getByLabel('Confirm new password').fill('Correct!Horse99Battery#Staple');
    await page.getByRole('button', { name: 'Create account and accept' }).click();

    await expect(page).toHaveURL(/\/home$/);
    const acceptCall = await page.evaluate(() =>
      ((window as unknown as Record<string, Array<{ method: string; path: string; body?: unknown }>>)['__xhrLog'] ?? [])
        .find((e) => e.path === '/invitations/accept-new'),
    );
    expect(acceptCall?.body).toEqual({
      token: 'secret-new-token',
      name: 'New Member',
      password: 'Correct!Horse99Battery#Staple',
    });
  });

  test('wrong signed-in account can sign out in place and keep the invitation', async ({ page }) => {
    await installMockXhr(page, {
      authenticated: true,
      userEmail: 'other@example.com',
      permissions: ['FLOW_READ'],
      previewResponse: {
        status: 'valid',
        organizationName: 'Northwind Labs',
        roleENUM: 'MEMBER',
        email: 'ada@example.com',
        expiresAt: '2027-01-08T00:00:00.000Z',
        hasAccount: true,
      },
    });

    await page.goto('/invite#token=secret-wrong-acct');
    await expect(page.getByRole('alert')).toContainText('other@example.com');
    await expect(page.getByRole('alert')).toContainText('ada@example.com');

    await page.getByRole('button', { name: 'Sign out and continue' }).click();
    await expect(page.getByText(/Sign in as ada@example.com/i)).toBeVisible();
  });

  test('shows missing-token message when opened without a token', async ({ page }) => {
    await installMockXhr(page, {});
    await page.goto('/invite');
    await expect(page.getByRole('alert')).toContainText(/missing an invitation token/i);
  });

  for (const [status, expected] of [
    ['invalid', /no longer valid/i],
    ['expired', /expired/i],
    ['used', /already been used/i],
  ] as const) {
    test(`shows "${status}" invitation message`, async ({ page }) => {
      await installMockXhr(page, { previewResponse: { status } });
      await page.goto(`/invite#token=tok-${status}`);
      await expect(page.getByRole('alert')).toContainText(expected);
    });
  }

  for (const [code, expected] of [
    ['ACCOUNT_CLOSED', /closed/i],
    ['INVITATION_EMAIL_MISMATCH', /different email address/i],
    ['INVITATION_INVALID', /no longer valid/i],
    ['INVITATION_EXPIRED', /expired/i],
    ['INVITATION_USED', /already been used/i],
    ['ALREADY_MEMBER', /already a member/i],
    ['FIRST_OWNER_HAS_STAFF_PASSWORD', /Set your own password/i],
    ['IMPERSONATION_NOT_ALLOWED', /acting as another user/i],
  ] as const) {
    test(`shows accept refusal for ${code}`, async ({ page }) => {
      await installMockXhr(page, {
        authenticated: true,
        userEmail: 'ada@example.com',
        permissions: ['FLOW_READ'],
        previewResponse: {
          status: 'valid',
          organizationName: 'Northwind Labs',
          roleENUM: 'MEMBER',
          email: 'ada@example.com',
          expiresAt: '2027-01-08T00:00:00.000Z',
          hasAccount: true,
        },
        acceptStatus: 422,
        acceptBody: { code },
      });

      await page.goto('/invite#token=tok-refuse');
      await page.getByRole('button', { name: 'Accept invitation' }).click();
      await expect(page.getByRole('alert')).toContainText(expected);
    });
  }

  test('shows accept-new refusal for ACCOUNT_EXISTS', async ({ page }) => {
    await installMockXhr(page, {
      authenticated: false,
      previewResponse: {
        status: 'valid',
        organizationName: 'Northwind Labs',
        roleENUM: 'MEMBER',
        email: 'existing@example.com',
        expiresAt: '2027-01-08T00:00:00.000Z',
        hasAccount: false,
      },
      acceptNewStatus: 409,
      acceptNewBody: { code: 'ACCOUNT_EXISTS' },
    });

    await page.goto('/invite#token=tok-exists');
    await page.getByLabel('Full name').fill('Existing User');
    await page.getByLabel('New password', { exact: true }).fill('Correct!Horse99Battery#Staple');
    await page.getByLabel('Confirm new password').fill('Correct!Horse99Battery#Staple');
    await page.getByRole('button', { name: 'Create account and accept' }).click();
    await expect(page.getByRole('alert')).toContainText(/already exists/i);
  });

  for (const [locale, membersHeading, inviteLabel, inviteTitle] of [
    ['en', 'Members', 'Invite member', 'Organization invitation'],
    ['es', 'Miembros', 'Invitar miembro', 'Invitación a la organización'],
    ['fr', 'Membres', 'Inviter un membre', 'Invitation à une organisation'],
  ] as const) {
    test(`renders members and invite pages cleanly at 390px in dark mode (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installMockXhr(page, {
        authenticated: true,
        locale,
        theme: 'dark',
        permissions: ['ORGANIZATION_READ', 'MEMBERSHIP_MANAGE', 'FLOW_READ'],
        grantableRoles: ['VIEWER', 'MEMBER'],
        previewResponse: {
          status: 'valid',
          organizationName: 'Northwind Labs',
          roleENUM: 'MEMBER',
          email: 'ada@example.com',
          expiresAt: '2027-01-08T00:00:00.000Z',
          hasAccount: true,
        },
      });

      await page.goto(`/organizations/${ORG_ID}/settings/members`);
      await expect(page.getByRole('heading', { name: membersHeading })).toBeVisible();
      await expect(page.getByRole('button', { name: inviteLabel })).toBeVisible();
      await expect(page.locator('html')).toHaveClass(/\bdark\b/);
      const membersOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(membersOverflow).toBeLessThanOrEqual(2);

      await page.goto('/invite#token=tok-dark-390');
      await expect(page.getByRole('heading', { name: inviteTitle })).toBeVisible();
      await expect(page.locator('html')).toHaveClass(/\bdark\b/);
      const inviteOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(inviteOverflow).toBeLessThanOrEqual(2);
    });
  }
});
