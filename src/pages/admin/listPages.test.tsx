import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { OrganizationsPage } from './OrganizationsPage/OrganizationsPage';
import { UsersPage } from './UsersPage/UsersPage';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let asked: URLSearchParams[] = [];

function Url() {
  return <output data-testid="url">{useLocation().search}</output>;
}

describe.each([
  ['organizations', '/organizations', <OrganizationsPage key="o" />],
  ['users', '/admin/users', <UsersPage key="u" />],
])('the list of %s, opened at ?page=3 (web-033-03, web-035-01)', (_what, path, page) => {
  beforeEach(() => {
    asked = [];
    server.use(
      http.get(path, ({ request }) => {
        asked.push(new URL(request.url).searchParams);
        return HttpResponse.json({ items: [], total: 100, page: 3, pageSize: 20 });
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/admin?page=3']}>
          {page}
          <Url />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });

  it('stays there', async () => {
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    await wait(450); // past the delay of the search
    expect(asked.map((p) => p.get('page'))).toEqual(['3']);
    expect(screen.getByTestId('url')).toHaveTextContent('?page=3');
  });

  it('goes to page 1 for another search', async () => {
    fireEvent.change(screen.getAllByRole('textbox')[0] ?? screen.getByRole('searchbox'), { target: { value: 'ann' } });
    await waitFor(() => expect(asked.at(-1)?.get('search')).toBe('ann'));
    expect(asked.at(-1)?.get('page')).toBe('1');
  });
});
