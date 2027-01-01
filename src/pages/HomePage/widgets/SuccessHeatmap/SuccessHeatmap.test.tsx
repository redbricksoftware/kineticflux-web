import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

import { client } from '@/api/client';
import { axiosResponse } from '@/test/axiosResponse';
import { SuccessHeatmap } from './SuccessHeatmap';

beforeEach(() => {
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

/** ISO day for today in UTC — matches the widget's local-axis builder. */
function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

describe('SuccessHeatmap', () => {
  it('shows empty state when no flows', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({ flowIds: [], flowNames: {}, cells: [] }));
    renderWithClient(<SuccessHeatmap orgId="org-1" />);
    await waitFor(() => expect(screen.getByText(/No flow activity in the last 30 days/)).toBeInTheDocument());
  });

  it('renders fixed-30d badge', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({ flowIds: [], flowNames: {}, cells: [] }));
    renderWithClient(<SuccessHeatmap orgId="org-1" />);
    await waitFor(() => expect(screen.getByText('Fixed 30d')).toBeInTheDocument());
    expect(screen.getByText('Counts finished runs')).toBeInTheDocument();
  });

  it('renders flow rows with a labeled cell per populated day', async () => {
    const bucket = todayIso();
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({
      flowIds: ['f1'],
      flowNames: { f1: 'Slack Welcome' },
      cells: [{ flowId: 'f1', bucket, successPct: 96.5, totalRuns: 124 }],
    }));
    renderWithClient(<SuccessHeatmap orgId="org-1" />);
    await waitFor(() => expect(screen.getByText('Slack Welcome')).toBeInTheDocument());
    // Tooltip/aria-label includes the success/runs phrasing.
    expect(screen.getByLabelText(/Slack Welcome, .*96\.5% success, 124 runs/)).toBeInTheDocument();
  });

  it('shows error banner on fetch failure', async () => {
    vi.mocked(client.get).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<SuccessHeatmap orgId="org-1" />);
    await waitFor(() => expect(screen.getByText(/Couldn't load heatmap/)).toBeInTheDocument());
  });
});
