import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { UpdateComponentsButton } from './UpdateComponentsButton';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: vi.fn().mockReturnValue('org-1'),
}));
// Modal is a heavy component; stub it so we can isolate button behavior
vi.mock('../updateComponents/UpdateComponentsModal', () => ({
  UpdateComponentsModal: () => <div data-testid="update-modal" />,
}));

const { client } = await import('@/api/client');

function wrap(children: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/flows/flow-1']}>
        <Routes>
          <Route path="/flows/:id" element={children} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('UpdateComponentsButton', () => {
  it('shows count badge when drift > 0', async () => {
    (client.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        flowVersionId: 'fv',
        computedAt: 'now',
        drift: [
          {
            vertexId: 'v1',
            componentId: 'test.x',
            stampedVersion: 1,
            liveVersion: 2,
            hasBreaking: false,
            entries: [],
          },
        ],
      },
    });
    render(wrap(<UpdateComponentsButton />));
    // Wait for query
    expect(await screen.findByText('1')).toBeInTheDocument();
    expect(screen.getByTestId('update-components-button')).not.toBeDisabled();
  });

  it('is hidden when drift is empty', async () => {
    (client.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { flowVersionId: 'fv', computedAt: 'now', drift: [] },
    });
    const { container } = render(wrap(<UpdateComponentsButton />));
    // Wait a tick for the query to resolve, then assert nothing rendered
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByTestId('update-components-button')).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it('renders null while data is loading', () => {
    (client.get as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));
    const { container } = render(wrap(<UpdateComponentsButton />));
    expect(container).toBeEmptyDOMElement();
  });
});
