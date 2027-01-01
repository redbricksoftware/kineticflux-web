import { test, expect, type Page } from '@playwright/test';

const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FLOW_ID = 'flow-schedule-e2e-1';

interface ScheduleSetupOptions {
  language?: 'en' | 'es' | 'fr';
  minIntervalSeconds?: number;
  initialData?: Record<string, unknown>;
}

async function setupScheduleCanvas(page: Page, options: ScheduleSetupOptions = {}) {
  const {
    language = 'en',
    minIntervalSeconds = 900,
    initialData = {
      frequency: 'daily',
      atTime: '09:00',
      timezone: 'America/New_York',
      overlapPolicy: 'SKIP',
      priorityTier: 'DEFAULT',
    },
  } = options;

  await page.addInitScript(
    ({ orgId, flowId, lang, minSeconds, nodeData }) => {
      try {
        window.localStorage.setItem('kf_locale', lang);
      } catch {
        // ignore storage errors
      }

      const flow = {
        flowId,
        organizationId: orgId,
        name: 'Schedule Verification Flow',
        description: '',
        icon: 'Workflow',
        gradient: '0',
        isActive: true,
        basedOnTemplateId: null,
        publishedVersionId: null,
        draftVersionId: 'ver-1',
        flowFailureContact: null,
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
        draftVersion: {
          flowVersionId: 'ver-1',
          flowId,
          versionNumber: 1,
          data: {
            nodes: [
              {
                id: 'sched-1',
                type: 'component',
                position: { x: 180, y: 140 },
                data: {
                  componentId: 'generic.schedule_trigger',
                  componentVersion: 2,
                  ...nodeData,
                },
              },
            ],
            edges: [],
            viewport: { x: 0, y: 0, zoom: 1 },
          },
          createdAt: '2026-06-01T00:00:00.000Z',
        },
        publishedVersion: null,
      };

      const savedPayloads: Array<{ data?: { nodes?: Array<{ data?: Record<string, unknown> }> } }> = [];
      (window as unknown as { __scheduleSavedPayloads?: typeof savedPayloads }).__scheduleSavedPayloads = savedPayloads;

      const origOpen = XMLHttpRequest.prototype.open;
      const origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...rest: unknown[]) {
        (this as unknown as Record<string, string>)['__mockMethod'] = String(method).toUpperCase();
        (this as unknown as Record<string, string>)['__mockUrl'] = String(url);
        return (origOpen as unknown as (...args: unknown[]) => void).apply(this, [method, url, ...rest]);
      };
      XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null, ...rest: unknown[]) {
        const rawUrl = (this as unknown as Record<string, string>)['__mockUrl'] ?? '';
        const method = (this as unknown as Record<string, string>)['__mockMethod'] ?? 'GET';
        let parsed: URL;
        try {
          parsed = new URL(rawUrl, window.location.origin);
        } catch {
          return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
        }
        const path = parsed.pathname;

        const respond = (status: number, data: unknown) => {
          const text = JSON.stringify(data);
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

        const perms = [
          'ORGANIZATION_READ',
          'ORGANIZATION_UPDATE',
          'FLOW_READ',
          'FLOW_EDIT',
          'FLOW_EXECUTE',
          'FLOW_PUBLISH',
          'FLOW_DELETE',
        ];
        if (path === '/auth/login' && method === 'POST') {
          const b64u = (v: unknown) =>
            btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          const now = Math.floor(Date.now() / 1000);
          const token = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({
            sub: '33333333-3333-3333-3333-333333333333',
            username: 'bryce@acme.com',
            iat: now,
            exp: now + 900,
            tokenVersion: 0,
            userPermissions: [{ organizationId: orgId, permissions: perms }],
          })}.${b64u('mock-sig')}`;
          return respond(200, {
            accessToken: token,
            user: {
              userId: '33333333-3333-3333-3333-333333333333',
              emailOrUserName: 'bryce@acme.com',
              name: 'Bryce Deneen',
              preferredLanguage: lang,
              preferredTheme: 'light',
              isAccountActive: true,
              mustChangePassword: false,
            },
          });
        }
        if (path === '/auth/useraccess') {
          return respond(200, { userPermissions: [{ organizationId: orgId, permissions: perms }] });
        }
        if (path === '/organizations') {
          return respond(200, [
            {
              organizationId: orgId,
              name: 'Acme Corp',
              slug: 'acme',
              runsMinScheduleIntervalSeconds: minSeconds,
            },
          ]);
        }
        if (path === `/organizations/${orgId}`) {
          return respond(200, {
            organizationId: orgId,
            name: 'Acme Corp',
            slug: 'acme',
            runsMinScheduleIntervalSeconds: minSeconds,
          });
        }
        if (path === `/organizations/${orgId}/flows`) return respond(200, { items: [flow], nextCursor: null });
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'GET') return respond(200, flow);
        if (path === `/organizations/${orgId}/flows/${flowId}` && method === 'PATCH') {
          const parsedBody = typeof body === 'string' ? (JSON.parse(body) as { data?: typeof flow.draftVersion.data }) : {};
          savedPayloads.push(parsedBody);
          if (parsedBody.data) {
            flow.draftVersion = { ...flow.draftVersion, data: parsedBody.data };
          }
          return respond(200, flow);
        }
        if (path === `/organizations/${orgId}/flows/${flowId}/versions`) {
          return respond(200, {
            items: [{ flowVersionId: 'ver-1', flowId, versionNumber: 1, createdAt: '2026-06-01T00:00:00.000Z' }],
            hasMore: false,
          });
        }
        if (path === `/organizations/${orgId}/components` || path === '/admin/components') {
          return respond(200, [
            {
              componentId: 'generic.schedule_trigger',
              vendor: 'generic',
              vendorDisplayName: 'Trigger',
              name: 'schedule_trigger',
              displayName: 'Schedule',
              description: 'Run on a recurring schedule.',
              icon: 'clock',
              category: 'TRIGGER',
              kind: 'TRIGGER',
              version: 2,
              changelog: [],
              inputs: [
                { type: 'DROPDOWN', name: 'frequency', displayName: 'Frequency', options: ['seconds', 'minutes', 'hourly', 'daily', 'weekly', 'monthly'], value: 'daily', noHandle: true },
                { type: 'INTEGER', name: 'interval', displayName: 'Every N', value: 1, noHandle: true, advanced: true },
                { type: 'STRING', name: 'atTime', displayName: 'At time', value: '09:00', noHandle: true },
                { type: 'MULTISELECT', name: 'daysOfWeek', displayName: 'Days of week', options: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], value: ['MON'], noHandle: true, advanced: true },
                { type: 'INTEGER', name: 'dayOfMonth', displayName: 'Day of month', value: 1, noHandle: true, advanced: true },
                { type: 'STRING', name: 'timezone', displayName: 'Timezone', value: 'UTC', noHandle: true },
                { type: 'DROPDOWN', name: 'overlapPolicy', displayName: 'If a previous run is still running', options: ['SKIP', 'ALLOW'], value: 'SKIP', noHandle: true },
                { type: 'DROPDOWN', name: 'priorityTier', displayName: 'Run priority', options: ['DEFAULT', 'HIGH', 'LOW'], value: 'DEFAULT', noHandle: true, advanced: true },
              ],
              outputs: [],
            },
          ]);
        }
        if (path.includes('/component-drift')) return respond(200, { draft: { drift: [], total: 0 }, published: { drift: [], total: 0 } });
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
        if (path.includes('/runs')) return respond(200, []);
        if (path.includes('/connectors')) return respond(200, []);
        if (path.includes('/todos')) return respond(200, []);
        if (path.includes('/triggers')) return respond(200, []);
        if (path.includes('/diagnoses')) return respond(200, []);
        if (path.includes('/interface')) return respond(422, { message: 'Not callable' });
        if (path.includes('/flow-drift-summary')) return respond(200, { items: [] });

        return (origSend as unknown as (...args: unknown[]) => void).apply(this, [body, ...rest]);
      };

      const origFetch = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        let pathname = rawUrl;
        try {
          pathname = new URL(rawUrl, window.location.origin).pathname;
        } catch {
          // keep raw
        }
        if (pathname.endsWith('/notifications/stream') || pathname.endsWith('/events')) {
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              init?.signal?.addEventListener('abort', () => {
                try { controller.close(); } catch { /* closed */ }
              }, { once: true });
            },
          });
          return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        return origFetch(input, init);
      };
    },
    { orgId: ACME_ORG_ID, flowId: FLOW_ID, lang: language, minSeconds: minIntervalSeconds, nodeData: initialData },
  );

  await page.goto('/login');
  const emailLabel = language === 'es' ? /correo|usuario/i : language === 'fr' ? /e-mail|courriel|nom d'utilisateur/i : /email/i;
  const passwordLabel = language === 'es' ? /contraseña/i : language === 'fr' ? /mot de passe/i : /password/i;
  const submitLabel = language === 'es' ? /iniciar sesión/i : language === 'fr' ? /se connecter|connexion/i : /sign in/i;
  await page.getByLabel(emailLabel).fill('bryce@acme.com');
  await page.getByLabel(passwordLabel).fill('password');
  await page.getByRole('button', { name: submitLabel }).click();
  await expect(page).toHaveURL(/\/home(?:$|\?)/, { timeout: 15_000 });
  await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });

  await page.evaluate(
    (targetUrl) => {
      window.history.pushState({}, '', targetUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
    `/flows/${FLOW_ID}`,
  );
  await expect(page.getByTestId('schedule-trigger-form').first()).toBeVisible({ timeout: 15_000 });
}

test('covers every repeat kind, minimum interval enforcement, and saves schedule payload', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setupScheduleCanvas(page, { minIntervalSeconds: 900 });

  const form = page.getByTestId('schedule-trigger-form').first();
  const freq = form.getByTestId('schedule-frequency');

  // With 900s org minimum, "seconds" is omitted from options.
  const freqValues = await freq.locator('option').evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
  expect(freqValues).not.toContain('seconds');
  expect(freqValues).toEqual(['minutes', 'hourly', 'daily', 'weekly', 'monthly']);

  // Minutes: entering 5 is below the 900s (15 min) org minimum and surfaces inline alert.
  await freq.selectOption('minutes');
  await form.getByTestId('schedule-interval').fill('5');
  await expect(form.getByRole('alert')).toContainText(/15/);
  await form.getByTestId('schedule-interval').fill('15');
  await expect(form.getByRole('alert')).toHaveCount(0);
  await expect(form.getByTestId('schedule-summary')).toContainText(/15/);

  // Hourly
  await freq.selectOption('hourly');
  await form.getByTestId('schedule-interval').fill('2');
  await expect(form.getByTestId('schedule-summary')).toContainText(/2/);

  // Weekly with Weekdays & Every day shortcuts
  await freq.selectOption('weekly');
  await form.getByRole('button', { name: 'Weekdays' }).click();
  await expect(form.getByTestId('schedule-day-MON')).toHaveAttribute('aria-pressed', 'true');
  await expect(form.getByTestId('schedule-day-SAT')).toHaveAttribute('aria-pressed', 'false');
  await form.getByRole('button', { name: 'Every day' }).click();
  await expect(form.getByTestId('schedule-day-SUN')).toHaveAttribute('aria-pressed', 'true');

  // Monthly day 31 shows short-month note
  await freq.selectOption('monthly');
  await form.getByTestId('schedule-day-of-month').fill('31');
  await expect(form.getByTestId('schedule-month-end-note')).toBeVisible();
  await form.getByTestId('schedule-at-time').fill('10:45');

  await page.getByTestId('save-button').click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __scheduleSavedPayloads?: unknown[] }).__scheduleSavedPayloads?.length ?? 0))
    .toBe(1);
  const saved = await page.evaluate(() => {
    const payloads = (window as unknown as { __scheduleSavedPayloads?: Array<{ data?: { nodes?: Array<{ data?: Record<string, unknown> }> } }> }).__scheduleSavedPayloads ?? [];
    return payloads[0]?.data?.nodes?.[0]?.data ?? {};
  });
  expect(saved.frequency).toBe('monthly');
  expect(saved.dayOfMonth).toBe(31);
  expect(saved.atTime).toBe('10:45');
  expect(saved.timezone).toBe('America/New_York');
});

test('computes next 3 runs accurately on spring-forward DST day (America/New_York)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date('2026-03-08T06:00:00.000Z'));
  await setupScheduleCanvas(page, {
    initialData: { frequency: 'daily', atTime: '02:30', timezone: 'America/New_York' },
  });

  const runs = await page.getByTestId('schedule-next-runs').first().locator('li').allTextContents();
  expect(runs).toHaveLength(3);
  expect(runs[0]).toMatch(/Mar 8/i);
  expect(runs[0]).toMatch(/3:30/);
  expect(runs[1]).toMatch(/Mar 9/i);
  expect(runs[1]).toMatch(/2:30/);
  expect(runs[2]).toMatch(/Mar 10/i);
  expect(runs[2]).toMatch(/2:30/);
});

test('computes next 3 runs accurately on fall-back DST day (America/New_York)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date('2026-11-01T04:30:00.000Z'));
  await setupScheduleCanvas(page, {
    initialData: { frequency: 'daily', atTime: '01:30', timezone: 'America/New_York' },
  });

  // Must pick the first (EDT) occurrence on Nov 1 without duplicating Nov 1 in EST.
  const runs = await page.getByTestId('schedule-next-runs').first().locator('li').allTextContents();
  expect(runs).toHaveLength(3);
  expect(runs[0]).toMatch(/Nov 1.*1:30.*EDT/i);
  expect(runs[1]).toMatch(/Nov 2.*1:30.*EST/i);
  expect(runs[2]).toMatch(/Nov 3.*1:30.*EST/i);
});

for (const [lang, expectedWord] of [
  ['es', /Todos los días|cada día|diario/i],
  ['fr', /Tous les jours|chaque jour|quotidien/i],
] as const) {
  test(`renders localized schedule summary in ${lang} with no raw translation keys`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupScheduleCanvas(page, { language: lang });

    const summary = await page.getByTestId('schedule-summary').first().textContent();
    expect(summary).toMatch(expectedWord);
    expect(summary).not.toMatch(/schedule\./);
    expect(await page.getByTestId('schedule-next-runs').first().locator('li').count()).toBe(3);
  });
}

test('keeps schedule controls inside viewport width on a dirty 390px canvas', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await setupScheduleCanvas(page);

  await page.getByTestId('schedule-at-time').first().fill('11:15');
  await expect(page.getByTestId('save-button')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('schedule-trigger-form').first()).toBeVisible();
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(390);
});
