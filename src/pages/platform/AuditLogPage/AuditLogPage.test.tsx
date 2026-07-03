import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

vi.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));

let auditResult: {
  data: unknown;
  isLoading: boolean;
  isError: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => void;
  isFetchingNextPage: boolean;
};

vi.mock('@/api/platform/useAuditLog', () => ({
  useAuditLog: () => auditResult,
}));

import { AuditLogPage } from './AuditLogPage';

describe('AuditLogPage i18n placeholders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auditResult = {
      data: undefined,
      isLoading: false,
      isError: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      isFetchingNextPage: false,
    };
  });

  it('renders actor input with localized placeholder (not bare "User ID")', () => {
    render(<AuditLogPage />);
    // The placeholder is sourced from t('auditLog.placeholder.actor') = "User ID"
    const input = screen.getByPlaceholderText('User ID');
    expect(input).toBeInTheDocument();
  });

  it('renders org input with localized placeholder', () => {
    render(<AuditLogPage />);
    const input = screen.getByPlaceholderText('Org ID');
    expect(input).toBeInTheDocument();
  });

  it('renders action input with localized placeholder', () => {
    render(<AuditLogPage />);
    const input = screen.getByPlaceholderText('e.g. org.created');
    expect(input).toBeInTheDocument();
  });

  // WEB-XUX-010: the primary filter-apply button was mislabeled "Load more"
  // (the same string used by the pagination button further down the page),
  // which described the wrong action entirely.
  it('WEB-XUX-010: labels the filter-apply button "Apply filters", not "Load more"', () => {
    render(<AuditLogPage />);
    expect(screen.getByRole('button', { name: 'Apply filters' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });
});
