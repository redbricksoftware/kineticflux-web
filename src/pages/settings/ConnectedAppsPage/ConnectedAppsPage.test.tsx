import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAlertStore } from '@/stores/alertStore';
import { queryClient } from '@/api/queryClient';
import { ConnectedAppsPage } from './ConnectedAppsPage';

const OWN = '/oauth/connected-apps';
const ORG = '/organizations/o-1/connected-apps';
const alerts = () => useAlertStore.getState().alerts;

const app = (n: number) => ({
  consentGrantId: `grant-${n}`,
  clientId: `client-${n}`,
  clientName: `App ${n}`,
  organizationId: 'o-1',
  organizationName: 'Acme',
  mcpServerId: 's-1',
  serverName: 'Sales tools',
  serverSlug: 'sales-tools',
  scopes: ['tools:read'],
  grantedAt: '2026-04-01T00:00:00Z',
  user: { userId: 'u-1', emailOrUserName: 'jane@acme.com', name: 'Jane' },
});

/** Answers like svc: pages by limit and offset, and a 404 for an app that is not there. */
function serve(path: string, count: number) {
  let apps = Array.from({ length: count }, (_, i) => app(i + 1));
  const deleted: string[] = [];
  server.use(
    http.get(path, ({ request }) => {
      const q = new URL(request.url).searchParams;
      const [limit, offset] = [Number(q.get('limit')), Number(q.get('offset'))];
      return HttpResponse.json({ items: apps.slice(offset, offset + limit), total: apps.length, limit, offset });
    }),
    http.delete(`${path}/:id`, ({ params }) => {
      const before = apps.length;
      apps = apps.filter((a) => a.consentGrantId !== params.id);
      deleted.push(String(params.id));
      return apps.length < before ? new HttpResponse(null, { status: 204 }) : HttpResponse.json({ message: 'raw' }, { status: 404 });
    }),
  );
  return { deleted, forget: () => (apps = []) };
}

function renderAt(url: string) {
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/settings/connected-apps" element={<ConnectedAppsPage />} />
          <Route path="/organizations/:orgId/settings/connected-apps" element={<ConnectedAppsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function disconnect(name: string) {
  await userEvent.click(await screen.findByRole('button', { name }));
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Disconnect' }));
}

describe('ConnectedAppsPage (D18)', () => {
  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
    queryClient.clear();
  });

  it('lists and disconnects what the signed-in user connected', async () => {
    const { deleted } = serve(OWN, 2);
    renderAt('/settings/connected-apps');
    expect(await screen.findByText('App 1')).toBeInTheDocument();
    expect(screen.getAllByText('Acme')).toHaveLength(2);
    expect(screen.getByText(/we do not verify it/i)).toBeInTheDocument();
    await disconnect('Disconnect App 1 from Sales tools');
    await waitFor(() => expect(screen.queryByText('App 1')).not.toBeInTheDocument());
    expect(deleted).toEqual(['grant-1']);
    expect(alerts()).toEqual([expect.objectContaining({ variant: 'success', title: 'App 1 disconnected' })]);
  });

  it("lists and disconnects what an organization's members connected, with their names", async () => {
    const { deleted } = serve(ORG, 1);
    renderAt('/organizations/o-1/settings/connected-apps');
    expect(await screen.findByText('jane@acme.com')).toBeInTheDocument();
    await disconnect('Disconnect App 1 of Jane from Sales tools');
    expect(await screen.findByText('No connected apps.')).toBeInTheDocument();
    expect(deleted).toEqual(['grant-1']);
  });

  it('goes back a page when the last app of the last page is gone', async () => {
    serve(OWN, 21);
    renderAt('/settings/connected-apps');
    await userEvent.click(await screen.findByRole('button', { name: /next/i }));
    await disconnect('Disconnect App 21 from Sales tools');
    expect(await screen.findByText('App 1')).toBeInTheDocument();
  });

  it('says so and refreshes the list when the app is already gone', async () => {
    const { forget } = serve(OWN, 1);
    renderAt('/settings/connected-apps');
    await screen.findByText('App 1');
    forget();
    await disconnect('Disconnect App 1 from Sales tools');
    expect(await screen.findByText('No connected apps.')).toBeInTheDocument();
    expect(alerts()).toEqual([expect.objectContaining({ variant: 'error' })]);
  });

  it('says that the list could not be loaded', async () => {
    server.use(http.get(OWN, () => HttpResponse.json({}, { status: 403 })));
    renderAt('/settings/connected-apps');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the connected apps.');
  });
});
