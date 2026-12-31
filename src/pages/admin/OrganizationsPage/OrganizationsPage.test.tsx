import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { queryClient } from '@/api/queryClient';
import { useAuthStore } from '@/auth/authStore';
import { OrganizationsPage } from './OrganizationsPage';

function open(superAdmin: boolean, answer: () => Response) {
  const asked = vi.fn();
  vi.spyOn(useAuthStore.getState(), 'hasPermission').mockReturnValue(superAdmin);
  server.use(
    http.get('/organizations', () =>
      HttpResponse.json({ items: [{ organizationId: 'o-1', name: 'Acme', slug: 'acme', isActive: true }], total: 1, page: 1, pageSize: 20 }),
    ),
    http.get('/organizations/creation', () => {
      asked();
      return answer();
    }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <OrganizationsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return asked;
}

const button = () => screen.queryByRole('button', { name: '+ Create org' });

describe('OrganizationsPage: the button to create an organization', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
  });

  it('is there when the installation takes another one', async () => {
    open(true, () => HttpResponse.json({ multipleAllowed: true, available: true }));
    await waitFor(() => expect(button()).toBeInTheDocument());
  });

  it('is not there when the installation has its one organization', async () => {
    const asked = open(true, () => HttpResponse.json({ multipleAllowed: false, available: false }));
    await screen.findByText('Acme');
    await waitFor(() => expect(queryClient.getQueryState(['organizations', 'creation'])?.status).toBe('success'));
    expect(asked).toHaveBeenCalled();
    expect(button()).not.toBeInTheDocument();
    expect(await screen.findByText(/set up for one organization/)).toBeInTheDocument();
  });

  it('stays when svc cannot say, since svc itself refuses', async () => {
    open(true, () => HttpResponse.json({}, { status: 404 }));
    await waitFor(() => expect(button()).toBeInTheDocument());
  });

  it('is not there for others, and svc is not asked', async () => {
    const asked = open(false, () => HttpResponse.json({ multipleAllowed: true, available: true }));
    await screen.findByText('Acme');
    expect(asked).not.toHaveBeenCalled();
    expect(button()).not.toBeInTheDocument();
  });
});
