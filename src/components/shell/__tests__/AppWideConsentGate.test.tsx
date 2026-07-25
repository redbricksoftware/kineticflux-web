import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';
import { renderWithProviders } from '@/test/renderWithProviders';

vi.mock('@/api/consent/usePendingConsents', () => ({
  usePendingConsents: vi.fn(),
}));
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: vi.fn(),
}));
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
    mockPending.mockReturnValue({ data: undefined, isError: true } as never);

    renderWithProviders(<AppWideConsentGate />);

    expect(screen.getByText(/something went wrong/i)).toBeInTheDocument();
  });
});
