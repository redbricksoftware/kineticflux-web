import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupI18nForTests } from '@/i18n/testUtils';
import { StartImpersonationForm } from './StartImpersonationForm';

setupI18nForTests();

// WEB-TEST-011: this component was previously exercised in zero tests —
// ImpersonationHistoryPage.test.tsx stubs it to `null`. It gates a
// privilege-escalation action (starting an impersonation session), so its
// validation and error paths deserve real coverage.

const VALID_USER_ID = '11111111-1111-1111-1111-111111111111';
const VALID_ORG_ID = '22222222-2222-2222-2222-222222222222';

function renderForm(props: Partial<React.ComponentProps<typeof StartImpersonationForm>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <StartImpersonationForm open onClose={onClose} prefilledUser={null} prefilledOrg={null} {...props} />
    </QueryClientProvider>,
  );
  return { onClose };
}

async function goToAdvancedMode() {
  await userEvent.click(screen.getByRole('button', { name: 'Advanced — paste raw UUIDs' }));
}

describe('StartImpersonationForm', () => {
  const originalLocation = window.location;
  let assignMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    assignMock = vi.fn();
    // jsdom's window.location.assign isn't configurable enough for
    // vi.spyOn — replace the whole location object for the test instead.
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, assign: assignMock },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    vi.restoreAllMocks();
  });

  it('disables submit until both target IDs are valid UUIDs and reason is 10-500 chars', async () => {
    renderForm();
    await goToAdvancedMode();

    const submitButton = screen.getByRole('button', { name: 'Start session' });
    expect(submitButton).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Target user UUID'), VALID_USER_ID);
    expect(submitButton).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Target organization UUID'), VALID_ORG_ID);
    expect(submitButton).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Why are you doing this?'), 'too short');
    expect(submitButton).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Why are you doing this?'), ' — now long enough');
    expect(submitButton).toBeEnabled();
  });

  it('submits the entered IDs + reason, closes the dialog, and navigates to /home on success', async () => {
    let capturedBody: unknown;
    server.use(
      http.post('/platform/impersonate', async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({ sessionId: 'sess-1' });
      }),
    );

    const { onClose } = renderForm();
    await goToAdvancedMode();
    await userEvent.type(screen.getByLabelText('Target user UUID'), VALID_USER_ID);
    await userEvent.type(screen.getByLabelText('Target organization UUID'), VALID_ORG_ID);
    await userEvent.type(screen.getByLabelText('Why are you doing this?'), 'testing the impersonation flow');

    await userEvent.click(screen.getByRole('button', { name: 'Start session' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(capturedBody).toEqual({
      targetUserId: VALID_USER_ID,
      targetOrgId: VALID_ORG_ID,
      reason: 'testing the impersonation flow',
    });
    expect(assignMock).toHaveBeenCalledWith('/home');
  });

  it('shows a translated error and does not close when the target is a platform admin', async () => {
    server.use(
      http.post('/platform/impersonate', () =>
        HttpResponse.json({ code: 'TARGET_IS_PLATFORM_ADMIN' }, { status: 409 }),
      ),
    );

    const { onClose } = renderForm();
    await goToAdvancedMode();
    await userEvent.type(screen.getByLabelText('Target user UUID'), VALID_USER_ID);
    await userEvent.type(screen.getByLabelText('Target organization UUID'), VALID_ORG_ID);
    await userEvent.type(screen.getByLabelText('Why are you doing this?'), 'testing the impersonation flow');
    await userEvent.click(screen.getByRole('button', { name: 'Start session' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot impersonate another platform admin.',
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows a translated error when the target is not a member of the org', async () => {
    server.use(
      http.post('/platform/impersonate', () =>
        HttpResponse.json({ code: 'TARGET_NOT_IN_ORG' }, { status: 409 }),
      ),
    );

    renderForm();
    await goToAdvancedMode();
    await userEvent.type(screen.getByLabelText('Target user UUID'), VALID_USER_ID);
    await userEvent.type(screen.getByLabelText('Target organization UUID'), VALID_ORG_ID);
    await userEvent.type(screen.getByLabelText('Why are you doing this?'), 'testing the impersonation flow');
    await userEvent.click(screen.getByRole('button', { name: 'Start session' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Target user is not a member of that organization.',
    );
  });

  it('pre-fills user and org from props when opened with a prefill (e.g. from the flows-inventory Impersonate action)', async () => {
    renderForm({
      prefilledUser: {
        userId: VALID_USER_ID,
        emailOrUserName: 'alice@example.com',
        name: 'Alice',
        primaryOrgId: VALID_ORG_ID,
        primaryOrgName: 'Acme Corp',
        orgMembershipCount: 1,
      },
      prefilledOrg: {
        organizationId: VALID_ORG_ID,
        name: 'Acme Corp',
        externalOrgId: 'ext-acme',
      },
    });

    // The picker mode (not advanced) shows the prefilled selections as the
    // combobox's already-selected state (a summary row, not a text input).
    expect(screen.getByText('Alice (alice@example.com)')).toBeInTheDocument();
    expect(screen.getAllByText('Acme Corp').length).toBeGreaterThan(0);

    // Reason is still required even with a prefill, so submit stays disabled.
    expect(screen.getByRole('button', { name: 'Start session' })).toBeDisabled();
  });
});
