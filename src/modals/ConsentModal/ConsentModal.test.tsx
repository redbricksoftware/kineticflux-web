import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';
import { RoleENUM } from '@kineticflux/shared-dto/enums/role.enum';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ConsentModal } from './ConsentModal';

const mockMutate = vi.fn();
let mockIsPending = false;

vi.mock('@/api/consent/useAcknowledgeConsent', () => ({
  useAcknowledgeConsent: () => ({
    mutate: mockMutate,
    isPending: mockIsPending,
  }),
}));

function makeNotice(overrides: Partial<PendingConsentNoticeDTO> = {}): PendingConsentNoticeDTO {
  return {
    noticeId: 'n1',
    key: 'tos',
    title: 'Terms of Service',
    body: 'Please **read** this.',
    version: 3,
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
  mockIsPending = false;
});

describe('ConsentModal', () => {
  it('renders the title and markdown body (bold -> <strong>)', () => {
    renderWithProviders(
      <ConsentModal notice={makeNotice()} orgId="org-1" open onAcknowledged={vi.fn()} />,
    );
    expect(screen.getByText('Terms of Service')).toBeInTheDocument();
    const strong = screen.getByText('read');
    expect(strong.tagName).toBe('STRONG');
  });

  it('does not inject raw HTML from the body — it appears as text, never a real element', () => {
    renderWithProviders(
      <ConsentModal
        notice={makeNotice({ body: '<script>alert(1)</script>' })}
        orgId="org-1"
        open
        onAcknowledged={vi.fn()}
      />,
    );
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
  });

  it('disables the acknowledge button and shows the requiresRole message when canSign is false', () => {
    renderWithProviders(
      <ConsentModal
        notice={makeNotice({ canSign: false, minAckRole: RoleENUM.ADMIN })}
        orgId="org-1"
        open
        onAcknowledged={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /acknowledge/i })).toBeDisabled();
    expect(screen.getByText(/ADMIN/)).toBeInTheDocument();
  });

  it('does not name a role when there is none (web-028-08)', () => {
    renderWithProviders(<ConsentModal notice={makeNotice({ canSign: false })} orgId="org-1" open onAcknowledged={vi.fn()} waysOut={<button>out</button>} />);
    expect(screen.getByText(/you are not a member of this organization/)).toBeInTheDocument();
    expect(screen.queryByText(/role/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'out' })).toBeInTheDocument();
  });

  it('calls mutate with { noticeId, noticeVersion } and wires onSuccess to onAcknowledged', () => {
    const onAcknowledged = vi.fn();
    renderWithProviders(
      <ConsentModal notice={makeNotice()} orgId="org-1" open onAcknowledged={onAcknowledged} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /acknowledge/i }));
    expect(mockMutate).toHaveBeenCalledWith(
      { noticeId: 'n1', noticeVersion: 3 },
      { onSuccess: expect.any(Function) },
    );
    (mockMutate.mock.calls[0]![1] as { onSuccess: () => void }).onSuccess();
    expect(onAcknowledged).toHaveBeenCalledWith(expect.objectContaining({ noticeId: 'n1', version: 3 }));
  });

  it('disables the acknowledge button while the mutation is pending', () => {
    mockIsPending = true;
    renderWithProviders(
      <ConsentModal notice={makeNotice()} orgId="org-1" open onAcknowledged={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: /acknowledge/i })).toBeDisabled();
  });

  it('renders no cancel button when onCancel is absent (blocking APP_WIDE variant)', () => {
    renderWithProviders(
      <ConsentModal notice={makeNotice()} orgId="org-1" open onAcknowledged={vi.fn()} />,
    );
    expect(screen.queryByRole('button', { name: /go back/i })).not.toBeInTheDocument();
  });

  it('renders and wires a cancel button when onCancel is provided (feature-gate variant)', () => {
    const onCancel = vi.fn();
    renderWithProviders(
      <ConsentModal
        notice={makeNotice()}
        orgId="org-1"
        open
        onAcknowledged={vi.fn()}
        onCancel={onCancel}
      />,
    );
    const cancelBtn = screen.getByRole('button', { name: /go back/i });
    fireEvent.click(cancelBtn);
    expect(onCancel).toHaveBeenCalled();
  });
});
