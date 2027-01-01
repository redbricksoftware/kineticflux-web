import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { useAlertStore } from '@/stores/alertStore';
import { RunNodeStatusContext } from './runs/RunEventsContext';
import { StopButton } from './StopButton';

function open() {
  const running = { runStatus: 'running', vertexStatus: new Map() } as unknown as React.ContextType<typeof RunNodeStatusContext>;
  renderWithProviders(
    <RunNodeStatusContext.Provider value={running}>
      <StopButton activeFlowRunId="run-1" orgId="org-1" canExecute />
    </RunNodeStatusContext.Provider>,
  );
}

describe('StopButton: a run that svc does not stop (web-046-04)', () => {
  const push = vi.fn();
  beforeEach(() => {
    push.mockClear();
    useAlertStore.setState({ push });
  });

  it('says so, and can be pressed again', async () => {
    server.use(http.post('*/organizations/org-1/runs/run-1/cancel', () => new HttpResponse(null, { status: 500 })));
    open();
    await userEvent.click(screen.getByTestId('stop-button'));
    await waitFor(() => expect(push).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', title: 'The run could not be stopped. It goes on.' })));
    expect(screen.getByTestId('stop-button')).toBeEnabled();
  });

  it('is silent and stays in Cancelling… state when the run had just ended', async () => {
    let asked = 0;
    server.use(http.post('*/organizations/org-1/runs/run-1/cancel', () => { asked++; return new HttpResponse(null, { status: 409 }); }));
    open();
    await userEvent.click(screen.getByTestId('stop-button'));
    await waitFor(() => expect(asked).toBe(1));
    expect(screen.getByTestId('stop-button')).toBeDisabled();
    expect(screen.getByTestId('stop-button')).toHaveTextContent('Cancelling…');
    expect(push).not.toHaveBeenCalled();
  });
});
