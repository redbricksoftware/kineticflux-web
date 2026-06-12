import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

const navigate = vi.fn();
vi.mock('react-router', () => ({
  useNavigate: () => navigate,
}));

const reportError = vi.fn();
vi.mock('@/lib/reportError', () => ({
  reportError: (...args: unknown[]) => reportError(...args),
}));

let searchData: { items: Array<{ type: string; id: string; url: string; label: string }>; nextCursor: string | null; interpretedAs: string } | undefined;
vi.mock('@/api/platform/useGlobalSearch', () => ({
  useGlobalSearch: () => ({ data: searchData, isFetching: false }),
}));

import { GlobalSearchDialog } from './GlobalSearchDialog';

describe('GlobalSearchDialog navigation guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('refuses to navigate to a non-relative (external) result url', () => {
    searchData = {
      items: [{ type: 'flow', id: '1', url: 'https://evil.test/steal', label: 'Phishy' }],
      nextCursor: null,
      interpretedAs: 'text',
    };
    render(<GlobalSearchDialog open onClose={() => {}} />);

    fireEvent.click(screen.getByRole('option'));

    expect(navigate).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalled();
  });

  it('navigates to a relative result url', () => {
    searchData = {
      items: [{ type: 'flow', id: '2', url: '/organizations/org-1/flows/2', label: 'My Flow' }],
      nextCursor: null,
      interpretedAs: 'text',
    };
    render(<GlobalSearchDialog open onClose={() => {}} />);

    fireEvent.click(screen.getByRole('option'));

    expect(navigate).toHaveBeenCalledWith('/organizations/org-1/flows/2');
  });

  // web-32-F4: open-redirect guard must also block protocol-relative (//host/path)
  // and backslash-relative (/\host/path) bypasses — the most common ways to
  // regress the guard without touching the absolute-URL check.
  it('refuses to navigate to a protocol-relative (// prefix) result url', () => {
    searchData = {
      items: [{ type: 'flow', id: '3', url: '//evil.test/steal', label: 'Phishy2' }],
      nextCursor: null,
      interpretedAs: 'text',
    };
    render(<GlobalSearchDialog open onClose={() => {}} />);

    fireEvent.click(screen.getByRole('option'));

    expect(navigate).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalled();
  });

  it('refuses to navigate to a backslash-relative (/\\ prefix) result url', () => {
    searchData = {
      items: [{ type: 'flow', id: '4', url: '/\\evil.test/steal', label: 'Phishy3' }],
      nextCursor: null,
      interpretedAs: 'text',
    };
    render(<GlobalSearchDialog open onClose={() => {}} />);

    fireEvent.click(screen.getByRole('option'));

    expect(navigate).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalled();
  });
});
