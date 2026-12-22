import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupI18nForTests } from '@/i18n/testUtils';
import type {
  PlatformLookupUserDTO,
  PlatformLookupOrgDTO,
  PlatformLookupUserMembershipDTO,
} from '@kineticflux/shared-dto/platform/platformLookup.dto';
import { StartImpersonationForm } from './StartImpersonationForm';

setupI18nForTests();

// WEB-TEST-011: this component was previously exercised in zero tests —
// ImpersonationHistoryPage.test.tsx stubs it to `null`. It gates a
// privilege-escalation action (starting an impersonation session), so its
// validation and error paths deserve real coverage.

const VALID_USER_ID = '11111111-1111-1111-1111-111111111111';
const VALID_ORG_ID = '22222222-2222-2222-2222-222222222222';

// Picker-path fixtures. usePlatformLookup is mocked (rather than routed through
// MSW) the same way ImpersonationHistoryPage.test.tsx mocks its sibling hooks —
// the mocked functions read these `let` bindings at call time, so tests just
// reassign them before rendering.
const ALICE_ID = '33333333-3333-3333-3333-333333333333';
const ORG_ACME_ID = '44444444-4444-4444-4444-444444444444';
const BOB_ID = '55555555-5555-5555-5555-555555555555';
const ORG_WIDGETS_ID = '66666666-6666-6666-6666-666666666666';
const ORG_GLOBEX_ID = '77777777-7777-7777-7777-777777777777';

const ALICE_ITEM: PlatformLookupUserDTO = {
  userId: ALICE_ID,
  emailOrUserName: 'alice@example.com',
  name: 'Alice',
  primaryOrgId: ORG_ACME_ID,
  primaryOrgName: 'Acme Corp',
  orgMembershipCount: 1,
};
const BOB_ITEM: PlatformLookupUserDTO = {
  userId: BOB_ID,
  emailOrUserName: 'bob@example.com',
  name: 'Bob',
  primaryOrgId: ORG_WIDGETS_ID,
  primaryOrgName: 'Widgets Inc',
  orgMembershipCount: 2,
};

let mockUserItems: PlatformLookupUserDTO[] = [];
let mockOrgItems: PlatformLookupOrgDTO[] = [];
let mockMembershipItems: PlatformLookupUserMembershipDTO[] = [];

vi.mock('@/api/platform/usePlatformLookup', () => ({
  useLookupUsers: () => ({ data: { items: mockUserItems, nextCursor: null }, isFetching: false }),
  useLookupOrgs: () => ({ data: { items: mockOrgItems, nextCursor: null }, isFetching: false }),
  useLookupUserMemberships: () => ({
    data: { items: mockMembershipItems, nextCursor: null },
    isFetching: false,
  }),
}));

/** Types into the user picker's search input and clicks the given result. */
async function pickUser(name: string) {
  const input = screen.getByLabelText('Target user');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: name.slice(0, 2).toLowerCase() } });
  const option = await screen.findByRole('option', { name: new RegExp(name) });
  fireEvent.click(option);
}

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
  let replaceMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    replaceMock = vi.fn();
    // jsdom's window.location.replace isn't configurable enough for
    // vi.spyOn — replace the whole location object for the test instead.
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, replace: replaceMock },
    });
    mockUserItems = [];
    mockOrgItems = [];
    mockMembershipItems = [];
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
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/home'));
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

  describe('picker mode', () => {
    it('auto-fills the org from the selected user\'s primary org', async () => {
      mockUserItems = [ALICE_ITEM];
      renderForm();

      await pickUser('Alice');

      expect(screen.getByText('Alice (alice@example.com)')).toBeInTheDocument();
      // "Acme Corp" legitimately renders twice once auto-filled: the user
      // combobox's secondary line AND the org combobox's own summary.
      expect((await screen.findAllByText('Acme Corp')).length).toBeGreaterThan(0);
    });

    it('keeps the org cleared after the operator clears it (does not snap back to the primary org) — F1 regression guard', async () => {
      mockUserItems = [ALICE_ITEM];
      renderForm();

      await pickUser('Alice');
      expect(await screen.findByRole('button', { name: 'Clear Target organization' })).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Clear Target organization' }));

      // The org search input must reopen — proves the clear stuck instead of
      // the auto-fill re-deriving the primary org back onto the next render
      // (which would keep rendering the "Change" summary chip instead). Scoped
      // to the org combobox's own Clear button rather than the org name text,
      // since the user combobox's secondary line still legitimately shows
      // "Acme Corp" regardless of what the org field is doing.
      expect(await screen.findByLabelText('Target organization')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Clear Target organization' })).not.toBeInTheDocument();
    });

    it('re-fills the org when a different user is subsequently selected', async () => {
      mockUserItems = [ALICE_ITEM, BOB_ITEM];
      renderForm();

      await pickUser('Alice');
      expect((await screen.findAllByText('Acme Corp')).length).toBeGreaterThan(0);

      // Selecting Alice again shows the "Change" summary rather than the search
      // input, so re-open the user combobox before picking Bob.
      await userEvent.click(screen.getByRole('button', { name: 'Clear Target user' }));
      await pickUser('Bob');

      expect((await screen.findAllByText('Widgets Inc')).length).toBeGreaterThan(0);
      // Alice (and her "Acme Corp" org) was fully replaced, not just cleared.
      expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
    });

    it('surfaces membership chips for a multi-org user and switches the org on click', async () => {
      mockUserItems = [BOB_ITEM];
      mockMembershipItems = [
        { organizationId: ORG_WIDGETS_ID, name: 'Widgets Inc', externalOrgId: null },
        { organizationId: ORG_GLOBEX_ID, name: 'Globex LLC', externalOrgId: 'ext-globex' },
      ];
      renderForm();

      await pickUser('Bob');
      await screen.findByRole('button', { name: 'Widgets Inc' });

      const widgetsChip = screen.getByRole('button', { name: 'Widgets Inc' });
      const globexChip = screen.getByRole('button', { name: 'Globex LLC' });
      expect(widgetsChip).toHaveAttribute('aria-pressed', 'true');
      expect(globexChip).toHaveAttribute('aria-pressed', 'false');

      await userEvent.click(globexChip);

      expect(globexChip).toHaveAttribute('aria-pressed', 'true');
      expect(widgetsChip).toHaveAttribute('aria-pressed', 'false');
    });

    it('enables submit only once user, org, and a valid reason are all present', async () => {
      mockUserItems = [ALICE_ITEM];
      renderForm();

      const submitButton = screen.getByRole('button', { name: 'Start session' });
      expect(submitButton).toBeDisabled();

      await pickUser('Alice');
      await screen.findAllByText('Acme Corp');
      // User + org are set (auto-filled), but reason is still empty.
      expect(submitButton).toBeDisabled();

      await userEvent.type(
        screen.getByLabelText('Why are you doing this?'),
        'testing the impersonation flow',
      );
      expect(submitButton).toBeEnabled();
    });

    it('carries the picker selections into the Advanced UUID fields when switching modes', async () => {
      mockUserItems = [ALICE_ITEM];
      renderForm();

      await pickUser('Alice');
      await screen.findAllByText('Acme Corp');

      await goToAdvancedMode();

      expect(screen.getByLabelText('Target user UUID')).toHaveValue(ALICE_ID);
      expect(screen.getByLabelText('Target organization UUID')).toHaveValue(ORG_ACME_ID);
    });

    it('hints that Advanced-mode UUIDs are preserved but not shown when switching back without a picker selection', async () => {
      renderForm();
      await goToAdvancedMode();
      await userEvent.type(screen.getByLabelText('Target user UUID'), VALID_USER_ID);
      await userEvent.type(screen.getByLabelText('Target organization UUID'), VALID_ORG_ID);

      await userEvent.click(screen.getByRole('button', { name: 'Back to picker' }));

      expect(
        screen.getByText(
          'Values entered in Advanced mode are preserved but not shown here. Switch back to Advanced to continue using them.',
        ),
      ).toBeInTheDocument();
    });
  });

  it('keeps submit disabled when the reason is whitespace-only (trimmed length must reach 10)', async () => {
    renderForm();
    await goToAdvancedMode();
    await userEvent.type(screen.getByLabelText('Target user UUID'), VALID_USER_ID);
    await userEvent.type(screen.getByLabelText('Target organization UUID'), VALID_ORG_ID);

    const submitButton = screen.getByRole('button', { name: 'Start session' });
    await userEvent.type(screen.getByLabelText('Why are you doing this?'), '          ');
    expect(submitButton).toBeDisabled();
  });

  it('trims the reason before submitting (leading/trailing whitespace not sent to the server)', async () => {
    let capturedBody: unknown;
    server.use(
      http.post('/platform/impersonate', async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({ sessionId: 'sess-1' });
      }),
    );

    renderForm();
    await goToAdvancedMode();
    await userEvent.type(screen.getByLabelText('Target user UUID'), VALID_USER_ID);
    await userEvent.type(screen.getByLabelText('Target organization UUID'), VALID_ORG_ID);
    await userEvent.type(
      screen.getByLabelText('Why are you doing this?'),
      '  testing the impersonation flow  ',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Start session' }));

    await waitFor(() => expect(capturedBody).toBeDefined());
    expect(capturedBody).toEqual({
      targetUserId: VALID_USER_ID,
      targetOrgId: VALID_ORG_ID,
      reason: 'testing the impersonation flow',
    });
  });
});
