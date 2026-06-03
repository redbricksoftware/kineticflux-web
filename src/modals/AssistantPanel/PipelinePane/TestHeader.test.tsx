import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TestHeader } from './TestHeader';
import { PipelineRunContext, type PipelineRunContextValue } from './PipelineRunContext';

const kickOffMock = vi.fn<(s: string) => Promise<string>>();

function makeCtx(over: Partial<PipelineRunContextValue> = {}): PipelineRunContextValue {
  return {
    testRunId: null,
    runStatus: 'idle',
    isInFlight: false,
    vertexStatus: new Map(),
    vertexError: new Map(),
    vertexDurationMs: new Map(),
    kickOff: kickOffMock,
    ...over,
  };
}

function renderHeader(over?: Partial<PipelineRunContextValue>) {
  return render(
    <PipelineRunContext.Provider value={makeCtx(over)}>
      <TestHeader />
    </PipelineRunContext.Provider>,
  );
}

describe('TestHeader', () => {
  beforeEach(() => {
    kickOffMock.mockReset();
    kickOffMock.mockResolvedValue('run-123');
  });

  it('renders the Test button enabled when default {} input is valid', () => {
    renderHeader();
    const btn = screen.getByTestId('pipeline-test-button');
    expect(btn).not.toBeDisabled();
  });

  it('clicking Test calls kickOff with the current inputs string', async () => {
    renderHeader();
    await userEvent.click(screen.getByTestId('pipeline-test-button'));
    expect(kickOffMock).toHaveBeenCalledWith('{}');
  });

  it('disables Test when JSON input is invalid (non-object)', async () => {
    renderHeader();
    // Open the inputs accordion
    await userEvent.click(screen.getByRole('button', { name: /inputs/i }));
    const textarea = screen.getByTestId('pipeline-inputs-textarea');
    await userEvent.clear(textarea);
    await userEvent.type(textarea, 'not json');
    expect(screen.getByTestId('pipeline-test-button')).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(/valid json/i);
  });

  it('disables Test while a run is in flight', () => {
    renderHeader({ isInFlight: true });
    expect(screen.getByTestId('pipeline-test-button')).toBeDisabled();
  });

  it('shows success icon on terminal success', () => {
    renderHeader({ runStatus: 'succeeded' });
    expect(screen.getByLabelText(/run succeeded/i)).toBeInTheDocument();
  });

  it('shows failure icon on terminal failure', () => {
    renderHeader({ runStatus: 'failed' });
    expect(screen.getByLabelText(/run failed/i)).toBeInTheDocument();
  });
});
