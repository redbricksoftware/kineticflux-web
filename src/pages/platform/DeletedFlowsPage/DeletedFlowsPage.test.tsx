/**
 * Page-level rendering tests for DeletedFlowsPage.
 * Hook-level envelope-unwrapping bug (H49/web-06-F1) is tested in
 * src/api/platform/__tests__/useDeletedFlows.test.ts.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

// Stub useLookupOrgs — OrgSelector calls it; we only need it not to crash.
vi.mock('@/api/platform/usePlatformLookup', () => ({
  useLookupOrgs: () => ({ data: undefined, isFetching: false }),
}));

import type { DeletedFlowRow } from '@/api/platform/useDeletedFlows';

let mockDeletedFlowsState: {
  data: DeletedFlowRow[] | undefined;
  isLoading: boolean;
  isError: boolean;
};

vi.mock('@/api/platform/useDeletedFlows', async (importActual) => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- vitest importActual generic requires inline import() type
  const actual = await importActual<typeof import('@/api/platform/useDeletedFlows')>();
  return {
    ...actual,
    useDeletedFlows: () => mockDeletedFlowsState,
    useRestoreFlow: () => ({ mutate: vi.fn(), isPending: false }),
  };
});

import { DeletedFlowsPage } from './DeletedFlowsPage';

describe('DeletedFlowsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDeletedFlowsState = { data: undefined, isLoading: false, isError: false };
  });

  it('shows org-selection prompt when no org is selected (initial state)', () => {
    // The page initialises with selectedOrgId = null.
    render(<DeletedFlowsPage />);
    expect(
      screen.getByText('Select an organization above to view its deleted flows.'),
    ).toBeInTheDocument();
    // The data table must not exist yet.
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
