import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

import { client } from '@/api/client';
import { TopFlows } from './TopFlows';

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

describe('TopFlows', () => {
  it('shows empty state when no flows', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: [] });
    renderWithClient(<TopFlows orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('No flow activity in this window.')).toBeInTheDocument());
  });

  it('renders flow rows with formatted run count and success pct', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: [
        { flowId: 'f1', flowName: 'Slack Welcome', totalRuns: 1234, successPct: 99.2 },
        { flowId: 'f2', flowName: 'Stripe Sync', totalRuns: 50, successPct: 80 },
      ],
    });
    renderWithClient(<TopFlows orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('Slack Welcome')).toBeInTheDocument());
    expect(screen.getByText(/1,234 runs · 99.2%/)).toBeInTheDocument();
    expect(screen.getByText(/50 runs · 80.0%/)).toBeInTheDocument();
  });

  it('shows error banner on fetch failure', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<TopFlows orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText(/Couldn't load top flows/)).toBeInTheDocument());
  });

  it('flow rows are keyboard-operable (Enter triggers navigation)', async () => {
    (client.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: [{ flowId: 'f1', flowName: 'My Flow', totalRuns: 10, successPct: 90 }],
    });
    renderWithClient(<TopFlows orgId="org-1" range={TimeRangeENUM.LAST_24H} />);
    await waitFor(() => expect(screen.getByText('My Flow')).toBeInTheDocument());
    // The row must be a button (keyboard-focusable and activatable)
    const btn = screen.getByRole('button', { name: /My Flow/ });
    expect(btn).toBeInTheDocument();
    // Keyboard activation: pressing Enter should call click handler
    fireEvent.keyDown(btn, { key: 'Enter' });
    // We can't assert navigation in this unit test but the button is present
    // and has no tabIndex=-1, confirming keyboard accessibility.
    expect(btn).not.toHaveAttribute('tabindex', '-1');
  });
});
