import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { RunToHereButton } from './RunToHereButton';

function wrap(ui: React.ReactElement) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}
    >
      {ui}
    </QueryClientProvider>,
  );
}

const baseProps = {
  orgId: 'o',
  flowId: 'f',
  targetVertexId: 'v-1',
  onEnsureSaved: vi.fn().mockResolvedValue(undefined) as () => Promise<void>,
  onRunStarted: vi.fn() as (flowRunId: string) => void,
};

describe('RunToHereButton', () => {
  it('executes directly with RERUN_ALL when preview returns no reusable outputs', async () => {
    let previewBody: unknown;
    let partialBody: unknown;
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial/preview', async ({ request }) => {
        previewBody = await request.json();
        return HttpResponse.json({ reusable: [], mustReExecute: ['v-1'], lastRunAt: null });
      }),
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', async ({ request }) => {
        partialBody = await request.json();
        return HttpResponse.json({ flowRunId: 'r-1', kind: 'PARTIAL' });
      }),
    );

    const onRunStarted = vi.fn();
    wrap(<RunToHereButton {...baseProps} onRunStarted={onRunStarted} />);

    fireEvent.click(screen.getByRole('button', { name: /run to here/i }));

    await waitFor(() => expect(onRunStarted).toHaveBeenCalledWith('r-1'));
    expect(previewBody).toEqual({ targetVertexId: 'v-1' });
    expect(partialBody).toEqual({ targetVertexId: 'v-1', reuseStrategy: 'RERUN_ALL' });
    expect(screen.queryByText(/reuse/i)).not.toBeInTheDocument();
  });

  it('shows ReusePromptPanel when preview returns reusable + recent lastRunAt; executes with REUSE on panel click', async () => {
    const recentTs = new Date(Date.now() - 5 * 60 * 1000).toISOString(); // 5 min ago
    let partialBody: unknown;
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial/preview', async () => {
        return HttpResponse.json({ reusable: ['A'], mustReExecute: ['v-1'], lastRunAt: recentTs });
      }),
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', async ({ request }) => {
        partialBody = await request.json();
        return HttpResponse.json({ flowRunId: 'r-2', kind: 'PARTIAL' });
      }),
    );

    const onRunStarted = vi.fn();
    wrap(<RunToHereButton {...baseProps} onRunStarted={onRunStarted} />);

    fireEvent.click(screen.getByRole('button', { name: /run to here/i }));

    // Panel should appear
    await waitFor(() =>
      expect(screen.getByText(/reuse 1 of 2 upstream outputs/i)).toBeInTheDocument(),
    );

    // Click Reuse
    fireEvent.click(screen.getByRole('button', { name: /^reuse$/i }));

    await waitFor(() => expect(onRunStarted).toHaveBeenCalledWith('r-2'));
    expect(partialBody).toEqual({ targetVertexId: 'v-1', reuseStrategy: 'REUSE' });
  });

  it('executes directly with RERUN_ALL when reusable exist but lastRunAt is > 24h ago', async () => {
    const oldTs = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(); // 25h ago
    let partialBody: unknown;
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial/preview', async () => {
        return HttpResponse.json({ reusable: ['A', 'B'], mustReExecute: ['v-1'], lastRunAt: oldTs });
      }),
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', async ({ request }) => {
        partialBody = await request.json();
        return HttpResponse.json({ flowRunId: 'r-3', kind: 'PARTIAL' });
      }),
    );

    const onRunStarted = vi.fn();
    wrap(<RunToHereButton {...baseProps} onRunStarted={onRunStarted} />);

    fireEvent.click(screen.getByRole('button', { name: /run to here/i }));

    await waitFor(() => expect(onRunStarted).toHaveBeenCalledWith('r-3'));
    expect(partialBody).toEqual({ targetVertexId: 'v-1', reuseStrategy: 'RERUN_ALL' });
    expect(screen.queryByText(/reuse \d+ of \d+ upstream/i)).not.toBeInTheDocument();
  });

  it('shows Re-run all option and calls with RERUN_ALL from the panel', async () => {
    const recentTs = new Date(Date.now() - 2 * 60 * 1000).toISOString(); // 2 min ago
    let partialBody: unknown;
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial/preview', async () => {
        return HttpResponse.json({ reusable: ['A'], mustReExecute: ['v-1'], lastRunAt: recentTs });
      }),
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', async ({ request }) => {
        partialBody = await request.json();
        return HttpResponse.json({ flowRunId: 'r-4', kind: 'PARTIAL' });
      }),
    );

    const onRunStarted = vi.fn();
    wrap(<RunToHereButton {...baseProps} onRunStarted={onRunStarted} />);

    fireEvent.click(screen.getByRole('button', { name: /run to here/i }));

    await waitFor(() =>
      expect(screen.getByText(/reuse 1 of 2 upstream outputs/i)).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole('button', { name: /re-run all/i }));

    await waitFor(() => expect(onRunStarted).toHaveBeenCalledWith('r-4'));
    expect(partialBody).toEqual({ targetVertexId: 'v-1', reuseStrategy: 'RERUN_ALL' });
  });
});
