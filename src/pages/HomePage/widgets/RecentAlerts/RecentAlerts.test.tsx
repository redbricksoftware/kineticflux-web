import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AlertSeverityENUM } from '@kineticflux/shared-dto/dist/shared/enums';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

import { client } from '@/api/client';
import { RecentAlerts } from './RecentAlerts';

beforeEach(() => {
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RecentAlerts', () => {
  it('shows empty checkmark state when no alerts', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: [] });
    renderWithClient(<RecentAlerts orgId="org-1" />);
    await waitFor(() => expect(screen.getByText(/No active alerts/)).toBeInTheDocument());
  });

  it('renders alert titles when present', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: [
        { alertId: 'a1', severity: AlertSeverityENUM.ERROR, title: 'Slack flow failed', ageMs: 60000, sourceRunId: 'run-1' },
        { alertId: 'a2', severity: AlertSeverityENUM.WARNING, title: 'Stripe slowdown', ageMs: 300000, sourceRunId: null },
      ],
    });
    renderWithClient(<RecentAlerts orgId="org-1" />);
    await waitFor(() => expect(screen.getByText('Slack flow failed')).toBeInTheDocument());
    expect(screen.getByText('Stripe slowdown')).toBeInTheDocument();
    expect(screen.getByText('1m ago')).toBeInTheDocument();
    expect(screen.getByText('5m ago')).toBeInTheDocument();
  });

  it('shows error banner on fetch failure', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<RecentAlerts orgId="org-1" />);
    await waitFor(() => expect(screen.getByText(/Couldn't load alerts/)).toBeInTheDocument());
  });
});
