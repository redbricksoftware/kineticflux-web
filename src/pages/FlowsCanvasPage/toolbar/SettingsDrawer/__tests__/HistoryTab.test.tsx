import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HistoryTab } from '../tabs/HistoryTab';

vi.mock('@/api/flows/useFlowVersions', () => ({
  useFlowVersions: () => ({
    data: { pages: [{ items: [
      {
        flowVersionId: 'v1',
        versionNumber: 1,
        createdAt: new Date().toISOString(),
        createdByUserId: 'user-12345678',
      },
    ] }] },
    isLoading: false,
    error: null,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  }),
  useFlowVersion: () => ({ data: null, isLoading: false, error: null }),
  useRevertFlow: () => ({ revert: vi.fn() }),
}));

describe('HistoryTab', () => {
  it('renders the version list', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <HistoryTab
          orgId="org-1"
          flowId="flow-1"
          publishedVersionId="v1"
          draftVersionId={null}
          canPublish
        />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId('version-row-v1')).toBeInTheDocument();
    expect(screen.getByTestId('version-published-badge-v1')).toBeInTheDocument();
  });

  it('does not render the side-panel chrome (no Close button, no panel testid)', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <HistoryTab
          orgId="org-1"
          flowId="flow-1"
          publishedVersionId="v1"
          draftVersionId={null}
          canPublish
        />
      </QueryClientProvider>,
    );
    expect(screen.queryByTestId('version-history-panel')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/close version history/i)).not.toBeInTheDocument();
  });
});
