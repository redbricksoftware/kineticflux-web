import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/auth/authStore';
import { TokenSvcAdminPage } from './index';
import type * as TokenSvcUi from '@redbricksoftware/token-svc-ui';

vi.mock('@redbricksoftware/token-svc-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof TokenSvcUi>();
  return {
    ...actual,
    AdminConsole: ({ basePath }: { basePath: string }) => (
      <div data-testid="admin-console-stub">basePath={basePath}</div>
    ),
  };
});

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('TokenSvcAdminPage', () => {
  beforeEach(() => {
    useAuthStore.setState({ accessToken: null, isRefreshing: false });
  });

  it('does not mount AdminConsole before auth is ready (FU-2 defense-in-depth gate)', () => {
    useAuthStore.setState({ accessToken: null, isRefreshing: false });
    render(<TokenSvcAdminPage />, { wrapper });

    expect(screen.queryByTestId('admin-console-stub')).toBeNull();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders <AdminConsole basePath="/admin/token-svc" /> once auth is ready', () => {
    useAuthStore.setState({ accessToken: 'test-token', isRefreshing: false });
    render(<TokenSvcAdminPage />, { wrapper });
    const stub = screen.getByTestId('admin-console-stub');
    expect(stub.textContent).toContain('basePath=/admin/token-svc');
  });
});
