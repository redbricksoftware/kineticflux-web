import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

import { client } from '@/api/client';
import { axiosResponse } from '@/test/axiosResponse';
import { createChartScene } from '@tanstack/charts';
import { ConnectorHealthDonut } from './ConnectorHealthDonut';
import { buildConnectorHealthDefinition } from './connectorHealthDefinition';

beforeEach(() => {
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('ConnectorHealthDonut', () => {
  it('shows empty state when no connectors', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({ healthy: 0, degraded: 0, error: 0, paused: 0, total: 0 }));
    renderWithClient(<ConnectorHealthDonut orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('No connectors configured yet.')).toBeInTheDocument());
  });

  it('renders the legend with bucket counts when populated', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({ healthy: 3, degraded: 1, error: 0, paused: 2, total: 6 }));
    renderWithClient(<ConnectorHealthDonut orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Healthy 3/)).toBeInTheDocument());
    expect(screen.getByText(/Degraded 1/)).toBeInTheDocument();
    expect(screen.getByText(/Paused 2/)).toBeInTheDocument();
    expect(screen.getByLabelText('Connector health')).toBeInTheDocument();
  });

  it('shows error banner on fetch failure', async () => {
    vi.mocked(client.get).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<ConnectorHealthDonut orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Couldn't load connector health/)).toBeInTheDocument());
  });

  it('draws one slice per non-empty bucket, in its own colour', () => {
    const scene = createChartScene(
      buildConnectorHealthDefinition([
        { label: 'Healthy', value: 3, color: '#16a34a' },
        { label: 'Error', value: 0, color: '#dc2626' },
        { label: 'Paused', value: 1, color: '#9ca3af' },
      ]),
      { width: 300, height: 192 },
    );
    expect(scene.points.map((p) => [p.datum.label, p.datum.value, p.color])).toEqual([
      ['Healthy', 3, '#16a34a'],
      ['Paused', 1, '#9ca3af'],
    ]);
  });
});
