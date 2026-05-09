import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

// Recharts uses ResponsiveContainer which needs a DOMRect; jsdom returns 0×0
// so the chart never renders SVG. Mock ResponsiveContainer with a fixed-size
// wrapper for tests.
vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 600, height: 300 }}>{children}</div>
    ),
  };
});

import { client } from '@/api/client';
import { ThroughputChart } from './ThroughputChart';

beforeEach(() => {
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('ThroughputChart', () => {
  it('shows empty state when no buckets', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: { buckets: [], bucketSizeSeconds: 3600 } });
    renderWithClient(<ThroughputChart orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('No traffic in this window.')).toBeInTheDocument());
  });

  it('renders the title', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: { buckets: [], bucketSizeSeconds: 3600 } });
    renderWithClient(<ThroughputChart orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    expect(screen.getByText('Event throughput')).toBeInTheDocument();
  });

  it('shows the error banner on fetch failure', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<ThroughputChart orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Couldn't load throughput/)).toBeInTheDocument());
  });
});
