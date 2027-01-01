import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { RunEventsProvider, useRunNodeStatusContext } from './runs/RunEventsContext';
import { StopButton } from './StopButton';

interface CapturedCall {
  init: {
    onopen?: (res: Response) => Promise<void>;
    onerror?: (err: unknown) => number | void;
  };
  reject: (err: unknown) => void;
}

const captured: CapturedCall[] = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((_url: string, init: CapturedCall['init']) => {
    let rejectFn: (err: unknown) => void = () => {};
    const promise = new Promise<void>((_resolve, reject) => {
      rejectFn = reject;
    });
    captured.push({ init, reject: rejectFn });
    return promise;
  }),
  EventStreamContentType: 'text/event-stream',
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: {
    getState: () => ({
      accessToken: 'stale-token',
      refreshAccessToken: vi.fn().mockResolvedValue('still-rejected-token'),
    }),
  },
}));

function StatusProbe() {
  const { runStatus, connectionStatus } = useRunNodeStatusContext();
  return (
    <>
      <span data-testid="probe-run-status">{runStatus}</span>
      <span data-testid="probe-connection-status">{connectionStatus}</span>
    </>
  );
}

describe('StopButton when the live SSE stream fails with 401 × 4', () => {
  beforeEach(() => {
    captured.length = 0;
  });

  it('ends Cancelling… via REST polling within a few seconds after stream loss', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let currentStatus: 'RUNNING' | 'CANCELLED' = 'RUNNING';
      let cancelCount = 0;

      server.use(
        http.get('*/organizations/org-1/runs/run-1', () =>
          HttpResponse.json({ flowRunId: 'run-1', status: currentStatus }),
        ),
        http.get('*/organizations/org-1/runs/run-1/vertex-results', () =>
          HttpResponse.json([]),
        ),
        http.post('*/organizations/org-1/runs/run-1/cancel', () => {
          cancelCount += 1;
          return HttpResponse.json({ ok: true });
        }),
      );

      renderWithProviders(
        <RunEventsProvider orgId="org-1" flowRunId="run-1">
          <StatusProbe />
          <StopButton activeFlowRunId="run-1" orgId="org-1" canExecute />
        </RunEventsProvider>,
      );

      await waitFor(() => expect(screen.getByTestId('probe-run-status')).toHaveTextContent('running'));
      expect(captured).toHaveLength(1);

      // Simulate 4 consecutive 401 responses from the SSE gateway (3 refreshes + fatal give-up).
      const call = captured[0]!;
      const unauthorized = {
        ok: false,
        status: 401,
        headers: { get: () => 'application/json' },
      } as unknown as Response;

      await act(async () => {
        for (let i = 0; i < 4; i += 1) {
          try {
            await call.init.onopen?.(unauthorized);
          } catch (err) {
            try {
              call.init.onerror?.(err);
            } catch (fatal) {
              call.reject(fatal);
              break;
            }
          }
        }
      });

      await waitFor(() => expect(screen.getByTestId('probe-connection-status')).toHaveTextContent('error'));

      // Press Stop while stream is permanently lost and backend hasn't written CANCELLED yet.
      fireEvent.click(screen.getByTestId('stop-button'));
      await waitFor(() => expect(cancelCount).toBe(1));
      expect(screen.getByTestId('stop-button')).toBeDisabled();
      expect(screen.getByTestId('stop-button')).toHaveTextContent('Cancelling…');

      // Now backend writes CANCELLED; polling must discover it within one RESYNC_POLL_MS (4s) cycle.
      currentStatus = 'CANCELLED';
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4_500);
      });

      await waitFor(() => expect(screen.getByTestId('probe-run-status')).toHaveTextContent('cancelled'));
      expect(screen.queryByTestId('stop-button')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
