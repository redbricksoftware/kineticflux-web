import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type * as ReactQuery from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { VersionHistoryView } from '../VersionHistoryPanel';

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('@/api/flows/useFlowVersions', () => ({
  useFlowVersions: () => ({
    data: {
      pages: [
        {
          items: [
            {
              flowVersionId: 'v1',
              flowId: 'f',
              organizationId: 'o',
              versionNumber: 1,
              createdAt: new Date().toISOString(),
              createdByUserId: 'u-abc12345',
              publishedAt: null,
            },
          ],
        },
      ],
    },
    isLoading: false,
    error: null,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  }),
  useFlowVersion: () => ({ data: null, isLoading: false, error: null }),
  // useRevertFlow returns { revert } — a function that returns a promise
  useRevertFlow: () => ({ revert: vi.fn().mockResolvedValue(undefined) }),
}));

// alertStore is called unconditionally at render time
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: () => ({ push: vi.fn() }),
}));

// useQueryClient is called unconditionally at render time
vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactQuery>();
  return {
    ...actual,
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  };
});

// flowQueryKey is imported at module level — mock the module
vi.mock('@/api/flows/useFlow', () => ({
  flowQueryKey: (_orgId: string, _flowId: string) => ['flow', _orgId, _flowId],
}));

// ── Helpers ──────────────────────────────────────────────────────────────────

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('VersionHistoryView readOnly', () => {
  it('shows Revert button when readOnly is omitted', () => {
    wrap(
      <VersionHistoryView
        orgId="o"
        flowId="f"
        publishedVersionId={null}
        draftVersionId={null}
        canPublish={true}
      />,
    );
    expect(screen.getByText(/revert/i)).toBeInTheDocument();
  });

  it('hides Revert button when readOnly=true', () => {
    wrap(
      <VersionHistoryView
        orgId="o"
        flowId="f"
        publishedVersionId={null}
        draftVersionId={null}
        canPublish={true}
        readOnly={true}
      />,
    );
    expect(screen.queryByText(/revert/i)).toBeNull();
  });
});
