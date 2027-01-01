import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { CreditsCard } from '../CreditsCard';

function renderCard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CreditsCard orgId={ACME_ORG_ID} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const BALANCE_URL = `/organizations/${ACME_ORG_ID}/token-svc/credit/balance`;
const POLICY_URL = `/organizations/${ACME_ORG_ID}/token-svc/credit/policy`;
const GRANT_URL = `/admin/token-svc/orgs/${ACME_ORG_ID}/credit/grants`;
const ADMIN_POLICY_URL = `/admin/token-svc/orgs/${ACME_ORG_ID}/credit/policy`;

/** Resolved English copy for the shared "digits only" terms-field message. */
const NOT_INTEGER_COPY = 'Enter a whole number — digits only, no decimals or signs.';
const ROLLOVER_RANGE_COPY = 'Enter a whole number from 0 to 100.';

const CONFIGURED_ACTIVE_BALANCE = {
  configured: true,
  canProceed: true,
  blockedBy: null,
  billingMode: 'PREPAID',
  allotmentCredits: '1000',
  grantedCredits: '1000',
  spentCredits: '250',
  remainingCredits: '750',
  overageCapCredits: null,
  effectiveLimitCredits: '1000',
};

const BLOCKED_BALANCE = {
  ...CONFIGURED_ACTIVE_BALANCE,
  canProceed: false,
  blockedBy: 'CREDITS',
  boundWindow: 'DAY',
  spentCredits: '1000',
  remainingCredits: '0',
};

const UNCONFIGURED_BALANCE = {
  configured: false,
  canProceed: true,
  blockedBy: null,
  billingMode: 'PREPAID',
  allotmentCredits: '0',
  grantedCredits: '0',
  spentCredits: '0',
  remainingCredits: '0',
  overageCapCredits: null,
  effectiveLimitCredits: '0',
};

const POLICY = {
  orgId: ACME_ORG_ID,
  billingMode: 'PREPAID',
  billingPeriod: 'MONTHLY',
  allotmentCredits: '1000',
  overageCapCredits: null,
  rolloverPercent: 0,
  thresholdPercents: [80, 95],
  negotiatedOverageRateMicroCents: null,
  dailyCutoffCredits: null,
  weeklyCutoffCredits: null,
  dailyWarningCredits: null,
  weeklyWarningCredits: null,
};

function mockBalance(body: Record<string, unknown>) {
  server.use(http.get(BALANCE_URL, () => HttpResponse.json(body)));
}

function mockPolicy(body: Record<string, unknown> = POLICY) {
  server.use(http.get(POLICY_URL, () => HttpResponse.json(body)));
}

/**
 * Records every admin policy PATCH body. Returned array stays empty when the
 * form blocks a submit client-side — the assertion that a validation rule
 * actually fires rather than deferring to the server's 400.
 */
function capturePolicyPatch(options: { status?: number; hang?: boolean } = {}) {
  const calls: Record<string, unknown>[] = [];
  server.use(
    http.patch(ADMIN_POLICY_URL, async ({ request }) => {
      calls.push((await request.json()) as Record<string, unknown>);
      if (options.hang === true) await new Promise(() => {});
      const status = options.status ?? 200;
      return status === 200
        ? HttpResponse.json(POLICY)
        : HttpResponse.json({ message: 'Terms rejected' }, { status });
    }),
  );
  return calls;
}

/** Records every grant POST body; replies with a minimal created grant row. */
function captureGrantPost(options: { status?: number } = {}) {
  const calls: Record<string, unknown>[] = [];
  server.use(
    http.post(GRANT_URL, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      calls.push(body);
      const status = options.status ?? 201;
      if (status !== 201) return HttpResponse.json({ message: 'Grant rejected' }, { status });
      return HttpResponse.json(
        {
          id: 'grant-1',
          orgId: ACME_ORG_ID,
          source: 'ADJUSTMENT',
          amountCredits: body.amountCredits,
          grantedAt: '2026-08-02T00:00:00Z',
          expiresAt: null,
          periodKey: null,
          metadata: { kind: 'OPS_ADJUSTMENT' },
          idempotencyKey: body.idempotencyKey,
          createdAt: '2026-08-02T00:00:00Z',
        },
        { status: 201 },
      );
    }),
  );
  return calls;
}

async function openTermsDialog() {
  fireEvent.click(await screen.findByRole('button', { name: /set billing terms/i }));
  return await screen.findByRole('button', { name: /save terms/i });
}

async function openGrantDialog() {
  fireEvent.click(await screen.findByRole('button', { name: /issue grant/i }));
  return await screen.findByRole('button', { name: /confirm grant/i });
}

/** Fill the grant dialog with a valid payload (leaves it unsubmitted). */
function fillGrantForm() {
  fireEvent.change(screen.getByLabelText(/amount \(credits\)/i), { target: { value: '100' } });
  fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: 'trial extension' } });
}

async function loginPlatformAdmin() {
  await useAuthStore
    .getState()
    .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });
}

describe('CreditsCard', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    localStorage.clear();
    // Alerts accumulate across tests otherwise, so a `find(variant==='error')`
    // would read a previous test's toast instead of this one's.
    useAlertStore.setState({ alerts: [] });
    mockPolicy();
  });

  it('names the start of overage and the date of waiting terms instead of a limit that is not one', async () => {
    await loginPlatformAdmin();
    mockBalance({ ...CONFIGURED_ACTIVE_BALANCE, billingMode: 'POSTPAID' });
    mockPolicy({ ...POLICY, billingMode: 'POSTPAID', termsEffectiveAt: '2027-01-01T00:00:00.000Z' });
    renderCard();
    expect(await screen.findByText(/use beyond 1,000 credits is billed as overage/i)).toBeInTheDocument();
    expect(await screen.findByText(/terms shown here apply from January 1, 2027/i)).toBeInTheDocument();
  });

  it.each([
    ['prepaid', { billingMode: 'PREPAID', overageCapCredits: null }],
    ['capped postpaid', { billingMode: 'POSTPAID', overageCapCredits: '500' }],
  ] as const)('shows a %s organization its limit, and speaks of no overage beyond it', async (_name, terms) => {
    await loginPlatformAdmin();
    mockBalance({ ...CONFIGURED_ACTIVE_BALANCE, ...terms });
    renderCard();
    expect((await screen.findByText('Effective limit')).nextElementSibling).toHaveTextContent(/^1,000$/);
    expect(screen.queryByText(/billed as overage/i)).not.toBeInTheDocument();
  });

  it('renders nothing without platform-level PLATFORM_ADMIN', async () => {
    // Org-scoped OWNER of Acme — no platform-level grants in the mock fixtures.
    await useAuthStore
      .getState()
      .login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
    const { container } = renderCard();

    expect(container).toBeEmptyDOMElement();
  });

  it('shows the unmetered copy for an unconfigured org', async () => {
    mockBalance(UNCONFIGURED_BALANCE);
    await loginPlatformAdmin();
    renderCard();

    expect(await screen.findByTestId('credits-unconfigured')).toHaveTextContent(
      /not on a credit plan/i,
    );
    // Both actions remain available so an ops admin can bootstrap the org.
    expect(screen.getByRole('button', { name: /set billing terms/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /issue grant/i })).toBeInTheDocument();
  });

  it('shows used credits and no limit set without a negative number for an unconfigured org with spend', async () => {
    mockBalance({
      ...UNCONFIGURED_BALANCE,
      spentCredits: '23',
      remainingCredits: '-23',
      effectiveLimitCredits: '0',
    });
    await loginPlatformAdmin();
    renderCard();

    const text = await screen.findByTestId('credits-unconfigured');
    expect(text).toHaveTextContent(/23 credits used/i);
    expect(text).toHaveTextContent(/no limit set/i);
    expect(text).not.toHaveTextContent(/-23/);
  });

  it('shows the active status and balance summary for a configured org', async () => {
    mockBalance(CONFIGURED_ACTIVE_BALANCE);
    await loginPlatformAdmin();
    renderCard();

    expect(await screen.findByText('Active')).toBeInTheDocument();
    expect(screen.getByText('750')).toBeInTheDocument(); // remaining
    expect(screen.getByText('250')).toBeInTheDocument(); // spent
  });

  it('shows the blocked status with the bound window for a credit-exhausted org', async () => {
    mockBalance(BLOCKED_BALANCE);
    await loginPlatformAdmin();
    renderCard();

    expect(await screen.findByText('Blocked')).toBeInTheDocument();
    expect(screen.getByTestId('credits-bound-window')).toHaveTextContent(/daily/i);
  });

  it('labels a negative grant amount as a clawback', async () => {
    mockBalance(CONFIGURED_ACTIVE_BALANCE);
    await loginPlatformAdmin();
    renderCard();

    fireEvent.click(await screen.findByRole('button', { name: /issue grant/i }));
    const amountInput = screen.getByLabelText(/amount \(credits\)/i);

    fireEvent.change(amountInput, { target: { value: '50' } });
    expect(screen.queryByTestId('credits-clawback-hint')).not.toBeInTheDocument();

    fireEvent.change(amountInput, { target: { value: '-50' } });
    expect(screen.getByTestId('credits-clawback-hint')).toBeInTheDocument();
  });

  it('submits a grant with a generated idempotency key', async () => {
    mockBalance(CONFIGURED_ACTIVE_BALANCE);
    await loginPlatformAdmin();
    let capturedBody: Record<string, unknown> | undefined;
    server.use(
      http.post(GRANT_URL, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: 'grant-1',
            orgId: ACME_ORG_ID,
            source: 'ADJUSTMENT',
            amountCredits: capturedBody.amountCredits,
            grantedAt: '2026-08-02T00:00:00Z',
            expiresAt: null,
            periodKey: null,
            metadata: { kind: 'OPS_ADJUSTMENT' },
            idempotencyKey: capturedBody.idempotencyKey,
            createdAt: '2026-08-02T00:00:00Z',
          },
          { status: 201 },
        );
      }),
    );
    renderCard();

    fireEvent.click(await screen.findByRole('button', { name: /issue grant/i }));
    fireEvent.change(screen.getByLabelText(/amount \(credits\)/i), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: 'trial extension' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm grant/i }));

    await waitFor(() => expect(capturedBody).toBeDefined());
    expect(capturedBody).toMatchObject({ amountCredits: '100', reason: 'trial extension' });
    expect(typeof capturedBody?.idempotencyKey).toBe('string');
    expect((capturedBody?.idempotencyKey as string).length).toBeGreaterThan(0);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /confirm grant/i })).not.toBeInTheDocument(),
    );
    expect(
      useAlertStore.getState().alerts.some((a) => a.variant === 'success'),
    ).toBe(true);
  });

  it('surfaces a server error on grant submit without closing the dialog', async () => {
    mockBalance(CONFIGURED_ACTIVE_BALANCE);
    await loginPlatformAdmin();
    server.use(
      http.post(GRANT_URL, () => HttpResponse.json({ message: 'Grant rejected' }, { status: 400 })),
    );
    renderCard();

    fireEvent.click(await screen.findByRole('button', { name: /issue grant/i }));
    fireEvent.change(screen.getByLabelText(/amount \(credits\)/i), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: 'trial extension' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm grant/i }));

    await waitFor(() =>
      expect(useAlertStore.getState().alerts.some((a) => a.variant === 'error')).toBe(true),
    );
    // The dialog stays open on failure so the admin can retry without re-entering data.
    expect(screen.getByRole('button', { name: /confirm grant/i })).toBeInTheDocument();
  });

  it('says so when svc answers with the grant of an earlier attempt, and does not claim the new amount (web-033-04)', async () => {
    mockBalance(CONFIGURED_ACTIVE_BALANCE);
    await loginPlatformAdmin();
    const keys: unknown[] = [];
    const recorded = new Map<unknown, unknown>();
    server.use(
      http.post(GRANT_URL, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        keys.push(body.idempotencyKey);
        const first = !recorded.has(body.idempotencyKey);
        if (first) recorded.set(body.idempotencyKey, body.amountCredits);
        if (keys.length === 1) return HttpResponse.error(); // recorded, but the answer is lost
        return HttpResponse.json({ id: 'g', orgId: ACME_ORG_ID, amountCredits: recorded.get(body.idempotencyKey) }, { status: 201 });
      }),
    );
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: /issue grant/i }));
    fireEvent.change(screen.getByLabelText(/amount \(credits\)/i), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: 'trial' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm grant/i }));
    await waitFor(() => expect(useAlertStore.getState().alerts).toHaveLength(1));

    fireEvent.change(screen.getByLabelText(/amount \(credits\)/i), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm grant/i }));
    await waitFor(() => expect(useAlertStore.getState().alerts).toHaveLength(2));
    const { alerts } = useAlertStore.getState();
    expect(alerts.some((a) => a.variant === 'success')).toBe(false);
    expect(alerts.some((a) => /with 100 credits.*500 credits were not granted/i.test(a.title))).toBe(true);
    expect(keys[1]).toBe(keys[0]);

    // Confirming again is a new grant, with a key of its own.
    fireEvent.click(screen.getByRole('button', { name: /confirm grant/i }));
    await waitFor(() => expect(useAlertStore.getState().alerts.some((a) => a.variant === 'success')).toBe(true));
    expect(keys[2]).not.toBe(keys[0]);
  });

  // -------------------------------------------------------------------------
  // Grant idempotency key. The key is what makes svc's ON CONFLICT DO NOTHING
  // replay work: every submit attempt within one dialog session MUST carry the
  // same key, or a double-click / retry-after-error silently issues a second
  // grant. The pre-existing coverage only asserted "some non-empty string",
  // which a per-submit `crypto.randomUUID()` would satisfy while double-
  // granting in production.
  // -------------------------------------------------------------------------
  describe('grant idempotency key', () => {
    it('reuses ONE key across a double-clicked submit', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      const calls = captureGrantPost();
      renderCard();

      const submit = await openGrantDialog();
      fillGrantForm();
      // Two synchronous clicks — the real double-click hazard: the first
      // submit's mutation has not started yet, so `isPending` cannot disable
      // the button in time.
      fireEvent.click(submit);
      fireEvent.click(submit);

      await waitFor(() => expect(calls.length).toBe(2));
      expect(calls[0]!.idempotencyKey).toBe(calls[1]!.idempotencyKey);
      expect(calls[0]!.idempotencyKey).toEqual(expect.any(String));
    });

    it('reuses the same key when retrying after a server error', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      const failed = captureGrantPost({ status: 400 });
      renderCard();

      const submit = await openGrantDialog();
      fillGrantForm();
      fireEvent.click(submit);
      await waitFor(() => expect(failed.length).toBe(1));

      // Retry in the still-open dialog — svc must see the SAME key so the
      // replay resolves to the original grant rather than a second one.
      const retried = captureGrantPost();
      fireEvent.click(screen.getByRole('button', { name: /confirm grant/i }));
      await waitFor(() => expect(retried.length).toBe(1));

      expect(retried[0]!.idempotencyKey).toBe(failed[0]!.idempotencyKey);
    });

    it('generates a NEW key each time the dialog is reopened', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      const calls = captureGrantPost();
      renderCard();

      const firstSubmit = await openGrantDialog();
      fillGrantForm();
      fireEvent.click(firstSubmit);
      await waitFor(() => expect(calls.length).toBe(1));
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: /confirm grant/i })).not.toBeInTheDocument(),
      );

      const secondSubmit = await openGrantDialog();
      fillGrantForm();
      fireEvent.click(secondSubmit);
      await waitFor(() => expect(calls.length).toBe(2));

      // A second, deliberate grant is a DIFFERENT grant — sharing the key
      // would make svc replay the first one and silently drop this credit.
      expect(calls[1]!.idempotencyKey).not.toBe(calls[0]!.idempotencyKey);
    });
  });

  // -------------------------------------------------------------------------
  // Billing-terms dialog. Previously untested end to end.
  // -------------------------------------------------------------------------
  describe('billing terms dialog', () => {
    it('prefills from the current policy, mapping nulls to blank and thresholds to a CSV', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      mockPolicy({
        ...POLICY,
        overageCapCredits: '250',
        rolloverPercent: 25,
        dailyCutoffCredits: '40',
        thresholdPercents: [80, 95],
      });
      await loginPlatformAdmin();
      renderCard();

      await openTermsDialog();

      expect(screen.getByLabelText(/allotment \(credits\)/i)).toHaveValue('1000');
      expect(screen.getByLabelText(/overage cap/i)).toHaveValue('250');
      expect(screen.getByLabelText(/rollover/i)).toHaveValue(25);
      expect(screen.getByLabelText(/alert thresholds/i)).toHaveValue('80, 95');
      expect(screen.getByLabelText(/daily cutoff/i)).toHaveValue('40');
      // Nullable fields with no value must arrive blank, NOT as the string "null".
      expect(screen.getByLabelText(/weekly cutoff/i)).toHaveValue('');
      expect(screen.getByLabelText(/negotiated overage rate/i)).toHaveValue('');
      expect(screen.getByLabelText(/daily warning/i)).toHaveValue('');
      expect(screen.getByLabelText(/weekly warning/i)).toHaveValue('');
    });

    it('sends null for blank nullables, trims padded values, and parses the threshold CSV', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      const calls = capturePolicyPatch();
      renderCard();

      const save = await openTermsDialog();
      fireEvent.change(screen.getByLabelText(/allotment \(credits\)/i), {
        target: { value: '2000' },
      });
      // Whitespace-only is a CLEAR, not a value — `x || null` kept the spaces
      // and the server answered 400.
      fireEvent.change(screen.getByLabelText(/overage cap/i), { target: { value: '   ' } });
      fireEvent.change(screen.getByLabelText(/daily cutoff/i), { target: { value: ' 40 ' } });
      fireEvent.change(screen.getByLabelText(/alert thresholds/i), {
        target: { value: '80, 95' },
      });
      fireEvent.click(save);

      await waitFor(() => expect(calls.length).toBe(1));
      expect(calls[0]).toEqual({
        billingMode: 'PREPAID',
        billingPeriod: 'MONTHLY',
        allotmentCredits: '2000',
        overageCapCredits: null,
        rolloverPercent: 0,
        negotiatedOverageRateMicroCents: null,
        thresholdPercents: [80, 95],
        dailyCutoffCredits: '40',
        weeklyCutoffCredits: null,
        dailyWarningCredits: null,
        weeklyWarningCredits: null,
      });
    });

    it('closes the dialog and confirms on a successful save', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      capturePolicyPatch();
      renderCard();

      const save = await openTermsDialog();
      fireEvent.click(save);

      await waitFor(() =>
        expect(screen.queryByRole('button', { name: /save terms/i })).not.toBeInTheDocument(),
      );
      expect(useAlertStore.getState().alerts.some((a) => a.variant === 'success')).toBe(true);
    });

    it('surfaces a server error without closing the dialog', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      capturePolicyPatch({ status: 400 });
      renderCard();

      const save = await openTermsDialog();
      fireEvent.click(save);

      await waitFor(() =>
        expect(useAlertStore.getState().alerts.some((a) => a.variant === 'error')).toBe(true),
      );
      expect(screen.getByRole('button', { name: /save terms/i })).toBeInTheDocument();
    });

    it('surfaces the FIELD detail from a Nest ValidationPipe array-message 400', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      server.use(
        http.patch(ADMIN_POLICY_URL, () =>
          HttpResponse.json(
            {
              statusCode: 400,
              error: 'Bad Request',
              message: ['allotmentCredits must be a number string'],
            },
            { status: 400 },
          ),
        ),
      );
      renderCard();

      const save = await openTermsDialog();
      fireEvent.click(save);

      await waitFor(() =>
        expect(useAlertStore.getState().alerts.some((a) => a.variant === 'error')).toBe(true),
      );
      const alert = useAlertStore.getState().alerts.find((a) => a.variant === 'error');
      expect(alert?.title).toBe('allotmentCredits must be a number string');
    });

    it('disables the save button while the PATCH is in flight', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      capturePolicyPatch({ hang: true });
      renderCard();

      const save = await openTermsDialog();
      fireEvent.click(save);

      await waitFor(() =>
        expect(screen.getByRole('button', { name: /save terms/i })).toBeDisabled(),
      );
    });
  });

  // -------------------------------------------------------------------------
  // Client-side validation. Every one of these values is rejected by the DTO's
  // `@IsNumberString({ no_symbols: true })` / `@Min`/`@Max`, so letting them
  // reach the wire only produces a 400 the admin has to decode.
  // -------------------------------------------------------------------------
  describe('terms field validation', () => {
    const INVALID_CASES: ReadonlyArray<readonly [label: RegExp, value: string]> = [
      [/overage cap/i, '12.5'],
      [/negotiated overage rate/i, '1e3'],
      [/daily cutoff/i, '-5'],
      [/weekly cutoff/i, '1 000'],
      [/daily warning/i, '12.5'],
      [/weekly warning/i, 'abc'],
    ];

    for (const [label, value] of INVALID_CASES) {
      it(`blocks the submit for ${label.source} = "${value}"`, async () => {
        mockBalance(CONFIGURED_ACTIVE_BALANCE);
        await loginPlatformAdmin();
        const calls = capturePolicyPatch();
        renderCard();

        const save = await openTermsDialog();
        fireEvent.change(screen.getByLabelText(label), { target: { value } });
        fireEvent.click(save);

        expect(await screen.findByText(NOT_INTEGER_COPY)).toBeInTheDocument();
        expect(calls).toEqual([]);
      });
    }

    it('blocks an out-of-range rolloverPercent', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      const calls = capturePolicyPatch();
      renderCard();

      const save = await openTermsDialog();
      fireEvent.change(screen.getByLabelText(/rollover/i), { target: { value: '150' } });
      fireEvent.click(save);

      expect(await screen.findByText(ROLLOVER_RANGE_COPY)).toBeInTheDocument();
      expect(calls).toEqual([]);
    });

    it('blocks a fractional rolloverPercent (a number input happily yields 1.5)', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      const calls = capturePolicyPatch();
      renderCard();

      const save = await openTermsDialog();
      fireEvent.change(screen.getByLabelText(/rollover/i), { target: { value: '1.5' } });
      fireEvent.click(save);

      expect(await screen.findByText(ROLLOVER_RANGE_COPY)).toBeInTheDocument();
      expect(calls).toEqual([]);
    });

    it('blocks a blank allotment and names the failing field', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      const calls = capturePolicyPatch();
      renderCard();

      const save = await openTermsDialog();
      fireEvent.change(screen.getByLabelText(/allotment \(credits\)/i), { target: { value: '' } });
      fireEvent.click(save);

      expect(await screen.findByText('This field is required.')).toBeInTheDocument();
      expect(calls).toEqual([]);
    });

    it('accepts a blank optional field (blank is a clear, not an invalid value)', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      const calls = capturePolicyPatch();
      renderCard();

      const save = await openTermsDialog();
      fireEvent.change(screen.getByLabelText(/overage cap/i), { target: { value: '' } });
      fireEvent.click(save);

      await waitFor(() => expect(calls.length).toBe(1));
      expect(screen.queryByText(NOT_INTEGER_COPY)).not.toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // Wire-contract drift. Every displayed credit figure is a bigint string by
  // contract; a drifted token-svc value used to throw out of BigInt() during
  // render and take the whole org-detail page down with it.
  // -------------------------------------------------------------------------
  describe('non-integer wire values', () => {
    it('renders a drifted balance figure verbatim instead of crashing the page', async () => {
      mockBalance({
        ...CONFIGURED_ACTIVE_BALANCE,
        remainingCredits: '12.5',
        spentCredits: '1e3',
      });
      await loginPlatformAdmin();
      renderCard();

      expect(await screen.findByText('12.5')).toBeInTheDocument();
      expect(screen.getByText('1e3')).toBeInTheDocument();
      // Still a live card, not a blanked-out error boundary.
      expect(screen.getByTestId('credits-card')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /issue grant/i })).toBeInTheDocument();
    });

    it('renders a drifted policy figure verbatim instead of crashing the page', async () => {
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      mockPolicy({ ...POLICY, overageCapCredits: '2.5e2' });
      await loginPlatformAdmin();
      renderCard();

      expect(await screen.findByText('2.5e2')).toBeInTheDocument();
      expect(screen.getByTestId('credits-card')).toBeInTheDocument();
    });

    it('falls back to an em-dash when a figure arrives empty', async () => {
      mockBalance({ ...CONFIGURED_ACTIVE_BALANCE, grantedCredits: '' });
      await loginPlatformAdmin();
      renderCard();

      expect(await screen.findByText('—')).toBeInTheDocument();
      expect(screen.getByTestId('credits-card')).toBeInTheDocument();
    });

    it('still formats a well-formed bigint string with locale separators', async () => {
      mockBalance({ ...CONFIGURED_ACTIVE_BALANCE, remainingCredits: '1234567' });
      await loginPlatformAdmin();
      renderCard();

      expect(await screen.findByText('1,234,567')).toBeInTheDocument();
    });
  });

  describe('the end of an Enterprise plan (D74 c)', () => {
    const TERMS_URL = `/admin/token-svc/billing/organizations/${ACME_ORG_ID}/enterprise-terms`;
    const SUBSCRIPTION_URL = `/organizations/${ACME_ORG_ID}/token-svc/billing/subscription`;
    const button = { name: 'End Enterprise plan' };
    const mayReadPlan = () => useAuthStore.setState({ userPermissions: [{ organizationId: null, permissions: ['PLATFORM_ADMIN', 'BILLING_MANAGE'] as never }] });

    it('asks first, and shows the plan that is there afterwards', async () => {
      let planKey = 'ENTERPRISE';
      let ended = 0;
      server.use(
        http.get(SUBSCRIPTION_URL, () => HttpResponse.json({ planKey, status: 'ACTIVE' })),
        http.delete(TERMS_URL, () => { ended++; planKey = 'TEAM'; return new HttpResponse(null, { status: 204 }); }),
      );
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      mayReadPlan();
      renderCard();
      fireEvent.click(await screen.findByRole('button', button));
      const question = await screen.findByRole('dialog', { name: /end the enterprise plan of this organization\?/i });
      expect(ended).toBe(0);
      fireEvent.click(within(question).getByRole('button', button));
      await waitFor(() => expect(screen.queryByRole('button', button)).not.toBeInTheDocument());
      expect(ended).toBe(1);
      expect(useAlertStore.getState().alerts.at(-1)).toMatchObject({ variant: 'success' });
    });

    it.each([
      ['SUBSCRIPTION_EXISTS', /^Stripe still bills a subscription.*Cancel it in Stripe/],
      ['SUBSCRIPTION_CHANGED', /changed at the same moment/],
    ])('says why it did not work: %s', async (code, words) => {
      server.use(http.delete(TERMS_URL, () => HttpResponse.json({ code, message: 'raw' }, { status: 409 })));
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin(); // may not read the plan: the button is there all the same
      renderCard();
      fireEvent.click(await screen.findByRole('button', button));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', button));
      await waitFor(() => expect(useAlertStore.getState().alerts.at(-1)?.title).toMatch(words));
    });

    it('is not offered for an organization on Team', async () => {
      server.use(http.get(SUBSCRIPTION_URL, () => HttpResponse.json({ planKey: 'TEAM', status: 'ACTIVE' })));
      mockBalance(CONFIGURED_ACTIVE_BALANCE);
      await loginPlatformAdmin();
      mayReadPlan();
      renderCard();
      await screen.findByRole('button', { name: /grant/i });
      await waitFor(() => expect(screen.queryByRole('button', button)).not.toBeInTheDocument());
    });
  });
});
