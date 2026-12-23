import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import { useLocation } from 'react-router';
import userEvent from '@testing-library/user-event';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';
import { renderWithProviders } from '@/test/renderWithProviders';

vi.mock('@/api/consent/usePendingConsents', () => ({
  usePendingConsents: vi.fn(),
}));
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: vi.fn(),
}));
const mockLogout = vi.fn();
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (sel: (s: { logout: typeof mockLogout; userPermissions: { organizationId: string }[] }) => unknown) =>
    sel({ logout: mockLogout, userPermissions: memberOf.map((organizationId) => ({ organizationId })) }),
}));
let memberOf: string[] = [];
let impersonating = false;
vi.mock('@/api/platform/useImpersonationCurrent', () => ({
  useImpersonationCurrent: () => ({ data: impersonating ? { session: {} } : undefined }),
}));
const mockEnd = vi.fn();
vi.mock('@/api/platform/useEndImpersonation', () => ({ useEndImpersonation: () => ({ mutate: mockEnd, isPending: false }) }));
vi.mock('../MemberOrgSwitcherModal', () => ({
  MemberOrgSwitcherModal: ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>close the switcher</button>,
}));
// ConsentModal has its own full unit coverage (Task 10) — stub it here so
// this test only asserts the gate's selection logic, not modal internals.
vi.mock('@/modals/ConsentModal/ConsentModal', () => ({
  ConsentModal: ({ notice, waysOut }: { notice: PendingConsentNoticeDTO; waysOut: ReactNode }) => (
    <div data-testid="consent-modal">{notice.title}{waysOut}</div>
  ),
}));

import { usePendingConsents } from '@/api/consent/usePendingConsents';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { AppWideConsentGate } from '../AppWideConsentGate';

const mockPending = vi.mocked(usePendingConsents);
const mockOrgId = vi.mocked(useActiveOrgId);

function makeNotice(overrides: Partial<PendingConsentNoticeDTO> = {}): PendingConsentNoticeDTO {
  return {
    noticeId: 'n1',
    key: 'tos',
    title: 'Terms of Service',
    body: 'body',
    version: 1,
    gateType: 'APP_WIDE',
    featureKey: null,
    minAckRole: null,
    ackMode: 'PER_USER',
    frequency: 'ONCE',
    canSign: true,
    satisfied: false,
    ...overrides,
  } as unknown as PendingConsentNoticeDTO;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockOrgId.mockReturnValue('org-1');
  memberOf = ['org-1'];
  impersonating = false;
});

describe('AppWideConsentGate', () => {
  it('renders the ConsentModal for an unsatisfied APP_WIDE notice', () => {
    mockPending.mockReturnValue({ data: [makeNotice()] } as never);

    renderWithProviders(<AppWideConsentGate />);

    expect(screen.getByTestId('consent-modal')).toHaveTextContent('Terms of Service');
  });

  it('renders nothing when there is no pending notice', () => {
    mockPending.mockReturnValue({ data: [] } as never);

    const { container } = renderWithProviders(<AppWideConsentGate />);

    expect(container).toBeEmptyDOMElement();
  });

  it('ignores an already-satisfied APP_WIDE notice', () => {
    mockPending.mockReturnValue({ data: [makeNotice({ satisfied: true })] } as never);

    const { container } = renderWithProviders(<AppWideConsentGate />);

    expect(container).toBeEmptyDOMElement();
  });

  it('ignores a FEATURE-gate notice (not APP_WIDE)', () => {
    mockPending.mockReturnValue({ data: [makeNotice({ gateType: 'FEATURE' as never })] } as never);

    const { container } = renderWithProviders(<AppWideConsentGate />);

    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when there is no active org', () => {
    mockOrgId.mockReturnValue(null);
    mockPending.mockReturnValue({ data: undefined } as never);

    const { container } = renderWithProviders(<AppWideConsentGate />);

    expect(container).toBeEmptyDOMElement();
  });

  // WEB-BUG-022 class audit: this gate shares usePendingConsents with
  // useConsentGate but had NO isLoading/isError handling at all — on a fetch
  // error, `data` stays undefined and the gate rendered nothing (unblocked),
  // even though this variant's own doc-comment says it's "blocking".
  it('blocks on a pending-consents fetch error instead of rendering nothing', () => {
    mockPending.mockReturnValue({ data: undefined, isError: true, refetch: vi.fn() } as never);

    renderWithProviders(<AppWideConsentGate />);

    expect(screen.getByText(/something went wrong/i)).toBeInTheDocument();
  });

  // Review follow-up: a fail-closed placeholder with NO way out is a UX dead
  // end (no-op onClose, no retry) — the user must have levers while the
  // posture stays fail-closed.
  it('wires the Retry button on the error placeholder to refetch()', async () => {
    const refetchMock = vi.fn();
    mockPending.mockReturnValue({ data: undefined, isError: true, refetch: refetchMock } as never);

    renderWithProviders(<AppWideConsentGate />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /retry/i }));

    expect(refetchMock).toHaveBeenCalled();
  });

  it('wires the logout affordance on the error placeholder to log out, which loads /login', async () => {
    mockPending.mockReturnValue({ data: undefined, isError: true, refetch: vi.fn() } as never);

    renderWithProviders(<AppWideConsentGate />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /log out/i }));

    expect(mockLogout).toHaveBeenCalledWith(); // to /login (sessionEnd.test.tsx)
  });

  // It covers the top bar and the sidebar.
  describe('ways out of a notice (web-011-02, web-028-08)', () => {
    const Path = () => <output>{useLocation().pathname}</output>;
    const show = (canSign: boolean) => {
      const refetch = vi.fn();
      mockPending.mockReturnValue({ data: [makeNotice({ canSign })], refetch } as never);
      renderWithProviders(<><AppWideConsentGate /><Path /></>);
      return { refetch, names: () => within(screen.getByTestId('consent-modal')).getAllByRole('button').map((b) => b.textContent) };
    };

    it('has a log out for everyone', async () => {
      expect(show(true).names()).toEqual(['Log out']);
      await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
      expect(mockLogout).toHaveBeenCalledWith();
    });

    it('asks svc again for who waits until somebody else has signed', async () => {
      const { refetch } = show(false);
      await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
      expect(refetch).toHaveBeenCalled();
    });

    it('lets a member of several organizations go to another one, and stays closed until then', async () => {
      memberOf = ['org-1', 'org-2'];
      show(false);
      await userEvent.click(screen.getByRole('button', { name: 'Switch organization' }));
      expect(screen.queryByTestId('consent-modal')).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'close the switcher' }));
      expect(screen.getByTestId('consent-modal')).toBeInTheDocument();
    });

    it('lets an administrator who is not a member go back to the list', async () => {
      memberOf = [];
      show(false);
      await userEvent.click(screen.getByRole('button', { name: 'Leave this organization' }));
      expect(screen.getByRole('status')).toHaveTextContent('/admin/organizations');
    });

    it('lets an administrator end the impersonation', async () => {
      impersonating = true;
      show(false);
      await userEvent.click(screen.getByRole('button', { name: 'End impersonation session' }));
      expect(mockEnd).toHaveBeenCalled();
    });
  });
});
