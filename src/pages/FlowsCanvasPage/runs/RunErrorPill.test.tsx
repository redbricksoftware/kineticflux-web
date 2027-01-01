import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RunNodeStatusContext } from './RunEventsContext';
import type { RunEventsState } from '@/api/runs/useRunEvents';
import { axiosResponse } from '@/test/axiosResponse';
import { RunErrorPill } from './RunErrorPill';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));
import { client } from '@/api/client';

function renderWithCtx(ctx: RunEventsState, ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RunNodeStatusContext.Provider value={ctx}>{ui}</RunNodeStatusContext.Provider>
    </QueryClientProvider>,
  );
}

describe('RunErrorPill', () => {
  beforeEach(() => vi.mocked(client.get).mockReset());

  it('renders nothing when run status is idle / running / succeeded / cancelled', () => {
    for (const runStatus of ['idle', 'running', 'succeeded', 'cancelled'] as const) {
      const ctx: RunEventsState = { runStatus, vertexStatus: new Map(), vertexErrors: new Map(), vertexOutputSummaries: new Map(), lastEventId: null, contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected' };
      const { container, unmount } = renderWithCtx(ctx, (
        <RunErrorPill orgId="org-1" flowRunId="fr-1" onJumpToVertex={() => {}} />
      ));
      expect(container.querySelector('[data-testid="run-error-pill"]')).toBeNull();
      unmount();
    }
  });

  it('activates on failed and timed_out', () => {
    for (const runStatus of ['failed', 'timed_out'] as const) {
      const ctx: RunEventsState = { runStatus, vertexStatus: new Map(), vertexErrors: new Map(), vertexOutputSummaries: new Map(), lastEventId: null, contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected' };
      const { unmount } = renderWithCtx(ctx, (
        <RunErrorPill orgId="org-1" flowRunId="fr-1" onJumpToVertex={() => {}} />
      ));
      expect(screen.getByTestId('run-error-pill')).toBeInTheDocument();
      unmount();
    }
  });

  it('opens the modal on click and calls onJumpToVertex with details.vertexId', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({
      error: {
        type: 'ComponentExecutionError',
        message: 'boom',
        stack: 'frame',
        details: { vertexId: 'v-1', componentType: 'http_request' },
      },
    }));
    const onJump = vi.fn();
    const ctx: RunEventsState = { runStatus: 'failed', vertexStatus: new Map(), vertexErrors: new Map(), vertexOutputSummaries: new Map(), lastEventId: null, contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected' };
    renderWithCtx(ctx, <RunErrorPill orgId="org-1" flowRunId="fr-1" onJumpToVertex={onJump} />);

    fireEvent.click(screen.getByTestId('run-error-pill'));
    await act(async () => { await Promise.resolve(); });
    expect(client.get).toHaveBeenCalledWith('/organizations/org-1/runs/fr-1/error');
    expect(await screen.findByText('"boom"')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /jump to failing vertex/i }));
    expect(onJump).toHaveBeenCalledWith('v-1');
  });

  it('renders inline Hide this run × button when onClear is provided', () => {
    const onClear = vi.fn();
    const ctx: RunEventsState = { runStatus: 'failed', vertexStatus: new Map(), vertexErrors: new Map(), vertexOutputSummaries: new Map(), lastEventId: null, contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected' };
    renderWithCtx(ctx, <RunErrorPill orgId="org-1" flowRunId="fr-1" onJumpToVertex={() => {}} onClear={onClear} />);

    const clearBtn = screen.getByTestId('clear-run-button');
    expect(clearBtn).toHaveAttribute('title', 'Hide this run');
    fireEvent.click(clearBtn);
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
