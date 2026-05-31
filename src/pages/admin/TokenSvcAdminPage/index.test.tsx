import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TokenSvcAdminPage } from './index';
import type * as TokenSvcUi from '@kineticflux/token-svc-ui';

vi.mock('@kineticflux/token-svc-ui', async (importOriginal) => {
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
  it('renders <AdminConsole basePath="/admin/token-svc" />', () => {
    render(<TokenSvcAdminPage />, { wrapper });
    const stub = screen.getByTestId('admin-console-stub');
    expect(stub.textContent).toContain('basePath=/admin/token-svc');
  });
});
