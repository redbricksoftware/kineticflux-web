import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { ConnectorHealthStatusENUM, TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

import { client } from '@/api/client';
import { ConnectorStatusTable } from './ConnectorStatusTable';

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

describe('ConnectorStatusTable', () => {
  it('shows empty state when no rows', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: [] });
    renderWithClient(<ConnectorStatusTable orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('No connector activity in this window.')).toBeInTheDocument());
  });

  it('renders rows with formatted error rate, latency, and run count', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: [
        { vendor: 'slack', displayName: 'Slack', status: ConnectorHealthStatusENUM.HEALTHY, errorRatePct: 0.5, p50LatencyMs: 120, totalRuns: 250 },
        { vendor: 'stripe', displayName: 'Stripe', status: ConnectorHealthStatusENUM.ERROR, errorRatePct: 25, p50LatencyMs: null, totalRuns: 40 },
      ],
    });
    renderWithClient(<ConnectorStatusTable orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('Slack')).toBeInTheDocument());
    expect(screen.getByText('Stripe')).toBeInTheDocument();
    expect(screen.getByText('0.50%')).toBeInTheDocument();
    expect(screen.getByText('120ms')).toBeInTheDocument();
    expect(screen.getByText('250')).toBeInTheDocument();
  });

  it('shows the error banner on fetch failure', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<ConnectorStatusTable orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Couldn't load connector status/)).toBeInTheDocument());
  });
});
