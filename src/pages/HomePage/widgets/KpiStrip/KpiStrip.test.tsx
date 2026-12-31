import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

import { client } from '@/api/client';
import { axiosResponse } from '@/test/axiosResponse';
import { KpiStrip } from './KpiStrip';

beforeEach(() => {
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('KpiStrip', () => {
  it('renders skeleton placeholders while loading', () => {
    vi.mocked(client.get).mockReturnValueOnce(new Promise(() => {}));
    renderWithClient(<KpiStrip orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    // Five label placeholders + value placeholders
    const skeletons = document.querySelectorAll('.animate-pulse');
    expect(skeletons.length).toBeGreaterThanOrEqual(5);
  });

  it('renders KPI values when data resolves', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({
      activeConnectors: { current: 12, previous: 10, deltaPct: 20, deltaDirection: 'UP' },
      eventsPerMin: { current: 4.2, previous: 4.0, deltaPct: 5, deltaDirection: 'UP' },
      errorRatePct: { current: 0.5, previous: 0.6, deltaPct: -16.67, deltaDirection: 'DOWN' },
      avgLatencyMs: { current: 1234, previous: 1500, deltaPct: -17.7, deltaDirection: 'DOWN' },
      slaCompliancePct: { current: 99.5, previous: 99.4, deltaPct: 0.1, deltaDirection: 'UP' },
      generatedAt: '', windowStart: '', windowEnd: '',
    }));
    renderWithClient(<KpiStrip orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('12')).toBeInTheDocument());
    expect(screen.getByText('Active connectors')).toBeInTheDocument();
    expect(screen.getByText('1.23s')).toBeInTheDocument();
  });

  it('renders an error banner with retry on failure', async () => {
    vi.mocked(client.get).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<KpiStrip orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Couldn't load KPIs/)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('refetch button triggers another fetch', async () => {
    vi.mocked(client.get).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<KpiStrip orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Couldn't load KPIs/)).toBeInTheDocument());
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({
      activeConnectors: { current: 1, previous: null, deltaPct: null, deltaDirection: 'FLAT' },
      eventsPerMin: { current: 0, previous: null, deltaPct: null, deltaDirection: 'FLAT' },
      errorRatePct: { current: 0, previous: null, deltaPct: null, deltaDirection: 'FLAT' },
      avgLatencyMs: { current: 0, previous: null, deltaPct: null, deltaDirection: 'FLAT' },
      slaCompliancePct: { current: 100, previous: null, deltaPct: null, deltaDirection: 'FLAT' },
      generatedAt: '', windowStart: '', windowEnd: '',
    }));
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByText('1')).toBeInTheDocument());
  });

  it('uses an auto-fit grid so five KPI cards fill the row without an orphan slot', () => {
    vi.mocked(client.get).mockReturnValueOnce(new Promise(() => {}));
    const { container } = renderWithClient(<KpiStrip orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    expect(container.firstElementChild).toHaveClass('grid-cols-[repeat(auto-fit,minmax(145px,1fr))]');
  });
});
