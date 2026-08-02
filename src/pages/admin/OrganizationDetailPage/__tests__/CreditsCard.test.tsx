import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

async function loginPlatformAdmin() {
  await useAuthStore
    .getState()
    .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });
}

describe('CreditsCard', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    localStorage.clear();
    mockPolicy();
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
});
