import { beforeEach, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { useAuthStore } from '@/auth/authStore';
import { server } from '@/mocks/server';
import { useMyOrgs } from './useMyOrgs';

const org = (organizationId: string) => ({ organizationId, name: `Name of ${organizationId}`, slug: organizationId, isActive: true });
const mine = (...ids: string[]) => ids.map((organizationId) => ({ organizationId, name: `Name of ${organizationId}`, slug: organizationId }));
const load = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useMyOrgs(), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> }).result;
};

beforeEach(() => {
  useAuthStore.setState({ userPermissions: [null, 'org-1', 'org-2'].map((organizationId) => ({ organizationId, permissions: [] })) });
  // svc's answer for an organization whose consent is yet to be given.
  server.use(http.get('/organizations/org-2', () => HttpResponse.json({ code: 'CONSENT_REQUIRED' }, { status: 403 })));
});

it('names every organization of the person, also one whose consent is yet to be given (web-011-01)', async () => {
  server.use(http.get('/organizations', () => HttpResponse.json({ items: [org('org-1'), org('org-2'), org('foreign')], total: 3, page: 1, pageSize: 100 })));
  const result = load();
  await waitFor(() => expect(result.current).toEqual({ orgs: mine('org-1', 'org-2'), isLoading: false, isError: false }));
});

it('goes on to the next page only until all are found', async () => {
  const pages = vi.fn();
  server.use(
    http.get('/organizations', ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page'));
      pages(page);
      return HttpResponse.json({ items: [org(page === 2 ? 'org-2' : page === 1 ? 'org-1' : 'x')], total: 900, page, pageSize: 100 });
    }),
  );
  const result = load();
  await waitFor(() => expect(result.current.orgs).toEqual(mine('org-1', 'org-2')));
  expect(pages.mock.calls).toEqual([[1], [2]]);
});

it('gives the ids when svc does not answer', async () => {
  server.use(http.get('/organizations', () => new HttpResponse(null, { status: 503 })));
  const result = load();
  await waitFor(() => expect(result.current).toMatchObject({ isError: true, orgs: [{ organizationId: 'org-1', name: 'org-1' }, { organizationId: 'org-2', name: 'org-2' }] }));
});
