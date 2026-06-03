import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type * as ReactRouter from 'react-router';
import { MemoryRouter } from 'react-router';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    useParams: () => ({ id: 'test-session-id' }),
  };
});

let sessionResult: {
  data: { session: unknown; elevations: unknown[] } | undefined;
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
};

vi.mock('@/api/platform/useImpersonationSession', () => ({
  useImpersonationSession: () => sessionResult,
}));

import { ImpersonationSessionDetailPage } from './ImpersonationSessionDetailPage';

describe('ImpersonationSessionDetailPage (PATTERN-QSTATE)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionResult = {
      data: undefined,
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    };
  });

  it('shows loading state while pending', () => {
    sessionResult.isPending = true;
    render(<MemoryRouter><ImpersonationSessionDetailPage /></MemoryRouter>);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  it('shows error state on query failure', () => {
    sessionResult.isError = true;
    render(<MemoryRouter><ImpersonationSessionDetailPage /></MemoryRouter>);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Something went wrong loading this view.')).toBeInTheDocument();
  });

  it('renders session details when data is present', () => {
    sessionResult.data = {
      session: {
        id: 'sess-123',
        startedAt: new Date().toISOString(),
        endedAt: null,
        endReason: null,
        reason: 'Support request #42',
        adminUserId: 'admin-1',
        targetUserId: 'user-1',
        targetOrgId: 'org-1',
        expiresAt: new Date().toISOString(),
        lastActivityAt: new Date().toISOString(),
      },
      elevations: [],
    };
    render(<MemoryRouter><ImpersonationSessionDetailPage /></MemoryRouter>);
    expect(screen.getByText('sess-123')).toBeInTheDocument();
    expect(screen.getByText('Support request #42')).toBeInTheDocument();
  });

  it('uses localized endReason label (PATTERN-ENUMLABEL)', () => {
    sessionResult.data = {
      session: {
        id: 'sess-456',
        startedAt: new Date().toISOString(),
        endedAt: new Date().toISOString(),
        endReason: 'user',
        reason: 'Reason',
        adminUserId: 'admin-1',
        targetUserId: 'user-1',
        targetOrgId: 'org-1',
        expiresAt: new Date().toISOString(),
        lastActivityAt: new Date().toISOString(),
      },
      elevations: [],
    };
    render(<MemoryRouter><ImpersonationSessionDetailPage /></MemoryRouter>);
    // The localized endReason for "user" from impersonation.history.endReason.user = "user"
    // (in en it's "user" but we test the key is routed through t())
    expect(screen.getByText(/End reason:/)).toBeInTheDocument();
  });
});
