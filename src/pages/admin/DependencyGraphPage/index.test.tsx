import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { UseQueryResult } from '@tanstack/react-query';
import type { AtlasPageDTO } from '@/api/dependency-graph/index';
import { DependencyGraphPage } from './index';

vi.mock('@xyflow/react', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  return {
    ReactFlow: ({ children }: { children?: React.ReactNode }) =>
      React.createElement('div', { 'data-testid': 'react-flow' }, children),
    Background: () => null,
    Controls: () => null,
  };
});

const mockUseDependencyAtlas = vi.fn<[string], UseQueryResult<AtlasPageDTO, Error>>();

vi.mock('@/api/dependency-graph/useDependencyAtlas', () => ({
  useDependencyAtlas: (...args: [string]) => mockUseDependencyAtlas(...args),
}));

const defaultQueryResult: UseQueryResult<AtlasPageDTO, Error> = {
  data: { nodes: [], edges: [], nextCursor: null },
  isLoading: false,
  error: null,
  isError: false,
  isPending: false,
  isSuccess: true,
  status: 'success',
  fetchStatus: 'idle',
  isFetching: false,
  isRefetching: false,
  isLoadingError: false,
  isRefetchError: false,
  isStale: false,
  isPlaceholderData: false,
  dataUpdatedAt: 0,
  errorUpdatedAt: 0,
  failureCount: 0,
  failureReason: null,
  errorUpdateCount: 0,
  isFetched: true,
  isFetchedAfterMount: true,
  isInitialLoading: false,
  isPaused: false,
  refetch: vi.fn() as UseQueryResult<AtlasPageDTO, Error>['refetch'],
  promise: Promise.resolve({ nodes: [], edges: [], nextCursor: null }),
};

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/organizations/test-org/admin/dependency-graph']}>
        <Routes>
          <Route
            path="/organizations/:orgId/admin/dependency-graph"
            element={children}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('DependencyGraphPage', () => {
  it('renders the title from i18n', () => {
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });
    expect(screen.getByText('Dependency Atlas')).toBeInTheDocument();
  });

  it('renders the subtitle from i18n', () => {
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });
    expect(
      screen.getByText('Connector instances, secrets, and the flows that depend on them.'),
    ).toBeInTheDocument();
  });

  it('renders the atlas canvas container', () => {
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });
    expect(screen.getByTestId('atlas-canvas')).toBeInTheDocument();
  });

  it('renders the ReactFlow stub inside the canvas', () => {
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });
    expect(screen.getByTestId('react-flow')).toBeInTheDocument();
  });

  it('renders the error message when useDependencyAtlas returns an error', () => {
    mockUseDependencyAtlas.mockReturnValue({
      ...defaultQueryResult,
      data: undefined,
      isLoading: false,
      error: new Error('network'),
      isError: true,
      isSuccess: false,
      status: 'error',
    });
    render(<DependencyGraphPage />, { wrapper });
    expect(
      screen.getByText('Failed to load the dependency graph. Try again.'),
    ).toBeInTheDocument();
  });
});
