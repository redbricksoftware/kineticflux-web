import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as ReactRouter from 'react-router';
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
  useAuthStore: (sel: (s: { logout: typeof mockLogout }) => unknown) => sel({ logout: mockLogout }),
}));
const navigateMock = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return { ...actual, useNavigate: () => navigateMock };
});
// ConsentModal has its own full unit coverage (Task 10) — stub it here so
// this test only asserts the gate's selection logic, not modal internals.
vi.mock('@/modals/ConsentModal/ConsentModal', () => ({
  ConsentModal: ({ notice }: { notice: PendingConsentNoticeDTO }) => <div data-testid="consent-modal">{notice.title}</div>,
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

  it('wires the logout affordance on the error placeholder to log out + navigate to /login', async () => {
    mockPending.mockReturnValue({ data: undefined, isError: true, refetch: vi.fn() } as never);

    renderWithProviders(<AppWideConsentGate />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /log out/i }));

    expect(mockLogout).toHaveBeenCalled();
    await vi.waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/login', { replace: true }));
  });
});
