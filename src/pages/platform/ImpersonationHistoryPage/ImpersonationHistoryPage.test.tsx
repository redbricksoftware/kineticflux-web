import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
}));

let historyResult: {
  data: { pages: Array<{ items: unknown[] }> } | undefined;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => void;
  refetch: () => void;
};
let currentSession: unknown;

vi.mock('@/api/platform/useImpersonationHistory', () => ({
  useImpersonationHistory: () => historyResult,
}));

vi.mock('@/api/platform/useImpersonationCurrent', () => ({
  useImpersonationCurrent: () => ({ data: currentSession }),
}));

// StartImpersonationForm pulls in several hooks; stub it out.
vi.mock('./StartImpersonationForm', () => ({
  StartImpersonationForm: () => null,
}));

import { ImpersonationHistoryPage } from './ImpersonationHistoryPage';

describe('ImpersonationHistoryPage (PATTERN-QSTATE)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentSession = undefined;
    historyResult = {
      data: undefined,
      isPending: false,
      isError: false,
      isFetching: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    };
  });

  it('shows loading state while pending', () => {
    historyResult.isPending = true;
    render(<ImpersonationHistoryPage />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  it('shows error state on query failure', () => {
    historyResult.isError = true;
    render(<ImpersonationHistoryPage />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Something went wrong loading this view.')).toBeInTheDocument();
  });

  it('shows empty state when data is empty and not pending', () => {
    historyResult.data = { pages: [{ items: [] }] };
    render(<ImpersonationHistoryPage />);
    expect(screen.getByText('No impersonation sessions yet.')).toBeInTheDocument();
  });

  it('does NOT fall through to empty state when isError', () => {
    historyResult.isError = true;
    historyResult.data = { pages: [{ items: [] }] };
    render(<ImpersonationHistoryPage />);
    // Error state takes precedence over empty state
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('No impersonation sessions yet.')).not.toBeInTheDocument();
  });
});
