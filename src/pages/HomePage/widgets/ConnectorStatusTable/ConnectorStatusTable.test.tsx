import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { ConnectorHealthStatusENUM, TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

const navigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<{ default: unknown }>('react-router');
  return { ...(actual as Record<string, unknown>), useNavigate: () => navigate };
});

import { client } from '@/api/client';
import { axiosResponse } from '@/test/axiosResponse';
import { ConnectorStatusTable } from './ConnectorStatusTable';

beforeEach(() => {
  vi.clearAllMocks();
  navigate.mockReset();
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
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse([]));
    renderWithClient(<ConnectorStatusTable orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('No connector activity in this window.')).toBeInTheDocument());
    expect(screen.getByText('Counts steps with a connector')).toBeInTheDocument();
  });

  it('renders rows with formatted error rate, latency, and run count', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse([
      { vendor: 'slack', displayName: 'Slack', status: ConnectorHealthStatusENUM.HEALTHY, errorRatePct: 0.5, p50LatencyMs: 120, totalRuns: 250 },
      { vendor: 'stripe', displayName: 'Stripe', status: ConnectorHealthStatusENUM.ERROR, errorRatePct: 25, p50LatencyMs: null, totalRuns: 40 },
    ]));
    renderWithClient(<ConnectorStatusTable orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('Slack')).toBeInTheDocument());
    expect(screen.getByText('Stripe')).toBeInTheDocument();
    expect(screen.getByText('0.50%')).toBeInTheDocument();
    expect(screen.getByText('120ms')).toBeInTheDocument();
    expect(screen.getByText('250')).toBeInTheDocument();
  });

  it('shows the error banner on fetch failure', async () => {
    vi.mocked(client.get).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<ConnectorStatusTable orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Couldn't load connector status/)).toBeInTheDocument());
  });

  it('connector rows are keyboard-operable: Enter and Space trigger navigation', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse([
      { vendor: 'slack', displayName: 'Slack', status: ConnectorHealthStatusENUM.HEALTHY, errorRatePct: 0.5, p50LatencyMs: 120, totalRuns: 250 },
    ]));
    renderWithClient(<ConnectorStatusTable orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('Slack')).toBeInTheDocument());

    const row = screen.getByRole('button');
    expect(row).toHaveAttribute('tabindex', '0');

    // Space key — web-28-F4: previous test fired the event but never asserted navigation.
    fireEvent.keyDown(row, { key: ' ' });
    expect(navigate).toHaveBeenCalledWith('/flows?connector=slack');
    navigate.mockReset();

    // Enter key should also trigger navigation.
    fireEvent.keyDown(row, { key: 'Enter' });
    expect(navigate).toHaveBeenCalledWith('/flows?connector=slack');
  });

  it('renders "Built-in" instead of raw "generic" vendor label', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse([
      { vendor: 'generic', displayName: 'generic', status: ConnectorHealthStatusENUM.HEALTHY, errorRatePct: 0, p50LatencyMs: 0, totalRuns: 10 },
    ]));
    renderWithClient(<ConnectorStatusTable orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('Built-in')).toBeInTheDocument());
    expect(screen.queryByText('generic')).not.toBeInTheDocument();
  });
});
