import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RunEventsProvider, useRunEventsContext, RunEventsContext } from './RunEventsContext';
import type { RunEventsState } from './useRunEvents';

// Stub fetchEventSource so useRunEvents doesn't open a real connection
vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn(() => new Promise(() => {})),
}));

function DisplayStatus() {
  const { runStatus, vertexStatus } = useRunEventsContext();
  return (
    <div>
      <span data-testid="run-status">{runStatus}</span>
      <span data-testid="vertex-count">{vertexStatus.size}</span>
    </div>
  );
}

describe('RunEventsContext', () => {
  it('provides idle default state without a provider', () => {
    render(<DisplayStatus />);
    expect(screen.getByTestId('run-status')).toHaveTextContent('idle');
    expect(screen.getByTestId('vertex-count')).toHaveTextContent('0');
  });

  it('provides state from RunEventsProvider', () => {
    render(
      <RunEventsProvider orgId="org-1" flowRunId="fr-1">
        <DisplayStatus />
      </RunEventsProvider>,
    );
    // With a stub EventSource, no events dispatched — stays idle.
    expect(screen.getByTestId('run-status')).toHaveTextContent('idle');
    expect(screen.getByTestId('vertex-count')).toHaveTextContent('0');
  });

  it('passes children through', () => {
    render(
      <RunEventsProvider orgId="org-1" flowRunId={null}>
        <span data-testid="child">hello</span>
      </RunEventsProvider>,
    );
    expect(screen.getByTestId('child')).toHaveTextContent('hello');
  });

  it('passes a custom state object via direct context injection', () => {
    const mockState: RunEventsState = {
      runStatus: 'running',
      vertexStatus: new Map([['v1', 'building']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: '3-0',
      contentBlocks: [], loopProgress: new Map(), logs: [],
    };
    render(
      <RunEventsContext.Provider value={mockState}>
        <DisplayStatus />
      </RunEventsContext.Provider>,
    );
    expect(screen.getByTestId('run-status')).toHaveTextContent('running');
    expect(screen.getByTestId('vertex-count')).toHaveTextContent('1');
  });
});
