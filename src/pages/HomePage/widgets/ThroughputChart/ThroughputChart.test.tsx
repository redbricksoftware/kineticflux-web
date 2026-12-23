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
import { ThroughputChart } from './ThroughputChart';
import { formatBucketLabel } from './formatBucketLabel';
import { buildThroughputDefinition } from './throughputDefinition';

beforeEach(() => {
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('ThroughputChart', () => {
  it('shows empty state when no buckets', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({ buckets: [], bucketSizeSeconds: 3600 }));
    renderWithClient(<ThroughputChart orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('No traffic in this window.')).toBeInTheDocument());
  });

  it('shows empty state when all zero-filled buckets have zero counts', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({
      buckets: [
        { bucketStart: '2026-04-09T00:00:00.000Z', successCount: 0, errorCount: 0 },
        { bucketStart: '2026-04-10T00:00:00.000Z', successCount: 0, errorCount: 0 },
        { bucketStart: '2026-04-11T00:00:00.000Z', successCount: 0, errorCount: 0 },
      ],
      bucketSizeSeconds: 86400,
    }));
    renderWithClient(<ThroughputChart orgId="org-1" range={TimeRangeENUM.LAST_30D} />);
    await waitFor(() => expect(screen.getByText('No traffic in this window.')).toBeInTheDocument());
  });

  it('renders the title', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({ buckets: [], bucketSizeSeconds: 3600 }));
    renderWithClient(<ThroughputChart orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    expect(screen.getByText('Event throughput')).toBeInTheDocument();
  });

  it('shows the error banner on fetch failure', async () => {
    vi.mocked(client.get).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<ThroughputChart orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Couldn't load throughput/)).toBeInTheDocument());
  });

  it('draws the chart, named for assistive tech, when there is traffic', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({
      buckets: [
        { bucketStart: '2026-04-09T00:00:00.000Z', successCount: 4, errorCount: 1 },
        { bucketStart: '2026-04-09T01:00:00.000Z', successCount: 7, errorCount: 0 },
      ],
      bucketSizeSeconds: 3600,
    }));
    renderWithClient(<ThroughputChart orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    expect(await screen.findByLabelText('Event throughput')).toBeInTheDocument();
  });

  it('keeps buckets apart when their formatted labels are identical', () => {
    const buckets = [
      { bucketStart: '2026-04-09T14:00:00.000Z', successCount: 4, errorCount: 1 },
      { bucketStart: '2026-04-10T14:00:00.000Z', successCount: 9, errorCount: 2 },
    ];
    const scene = createChartScene(
      buildThroughputDefinition({ buckets, labels: { success: 'Success', error: 'Error' }, formatBucket: () => '14:00' }),
      { width: 600, height: 192 },
    );
    // One interactive point per bucket per series; the fills add none.
    expect(scene.points).toHaveLength(4);
    expect(new Set(scene.points.map((p) => p.x)).size).toBe(2);
    expect(scene.points.filter((p) => p.groupLabel === 'Success').map((p) => p.yValue)).toEqual([4, 9]);
  });

  it('names a day of the last 30 as svc cut it, in UTC (web-049-08)', () => {
    const midnight = '2026-04-09T00:00:00.000Z';
    const day = new Date(midnight).toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const format = vi.spyOn(Date.prototype, 'toLocaleDateString');

    expect(formatBucketLabel(midnight, TimeRangeENUM.LAST_30D)).toBe(day);
    expect(format).toHaveBeenCalledWith([], expect.objectContaining({ timeZone: 'UTC' }));
    format.mockRestore();
  });
});
