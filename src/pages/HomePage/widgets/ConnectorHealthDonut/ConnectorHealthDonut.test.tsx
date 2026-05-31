import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import type * as Recharts from 'recharts';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof Recharts>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 600, height: 300 }}>{children}</div>
    ),
  };
});

import { client } from '@/api/client';
import { ConnectorHealthDonut } from './ConnectorHealthDonut';

beforeEach(() => {
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('ConnectorHealthDonut', () => {
  it('shows empty state when no connectors', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: { healthy: 0, degraded: 0, error: 0, paused: 0, total: 0 } });
    renderWithClient(<ConnectorHealthDonut orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('No connectors configured yet.')).toBeInTheDocument());
  });

  it('renders the legend with bucket counts when populated', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: { healthy: 3, degraded: 1, error: 0, paused: 2, total: 6 } });
    renderWithClient(<ConnectorHealthDonut orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Healthy 3/)).toBeInTheDocument());
    expect(screen.getByText(/Degraded 1/)).toBeInTheDocument();
    expect(screen.getByText(/Paused 2/)).toBeInTheDocument();
  });

  it('shows error banner on fetch failure', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<ConnectorHealthDonut orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Couldn't load connector health/)).toBeInTheDocument());
  });
});
