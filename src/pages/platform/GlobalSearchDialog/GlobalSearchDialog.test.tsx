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

let searchData: { results: Array<{ type: string; id: string; url: string; label: string }>; interpretedAs: string } | undefined;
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
      results: [{ type: 'flow', id: '1', url: 'https://evil.test/steal', label: 'Phishy' }],
      interpretedAs: 'text',
    };
    render(<GlobalSearchDialog open onClose={() => {}} />);

    fireEvent.click(screen.getByRole('option'));

    expect(navigate).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalled();
  });

  it('navigates to a relative result url', () => {
    searchData = {
      results: [{ type: 'flow', id: '2', url: '/organizations/org-1/flows/2', label: 'My Flow' }],
      interpretedAs: 'text',
    };
    render(<GlobalSearchDialog open onClose={() => {}} />);

    fireEvent.click(screen.getByRole('option'));

    expect(navigate).toHaveBeenCalledWith('/organizations/org-1/flows/2');
  });
});
